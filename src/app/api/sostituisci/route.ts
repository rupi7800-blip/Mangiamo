import { NextResponse } from "next/server";
import { leggiRichiesta } from "@/lib/protezione";
import { z } from "zod";
import { pianoSchema, richiestaSchema } from "@/lib/schema";
import { analizzaPiano } from "@/lib/bilancio";
import { obiettivoDa } from "@/lib/calcolo";
import { ChiaveMancante, ChiaveNonValida, ErroreRisposta, RispostaTroncata, sostituisciPasto } from "@/lib/ia";
import Anthropic from "@anthropic-ai/sdk";
import { modello, scelteDaIntestazione } from "@/lib/modelli";
import { listaSpesa, sostituisciPastoNelPiano } from "@/lib/spesa";
import { frequenzeRispettate, giorniAttesi, pastoHa } from "@/lib/frequenze";
import { alimentiDelPasto, alimentiRipetuti, pastiUguali, valutaPasto } from "@/lib/qualita";
import { sommaConsumo, type Consumo } from "@/lib/modelli";

const corpoSchema = z.object({
  richiesta: richiestaSchema, piano: pianoSchema,
  giorno: z.number().int().min(0), pasto: z.number().int().min(0),
});

export async function POST(req: Request) {
  const letta = await leggiRichiesta(req);
  if ("risposta" in letta) return letta.risposta;
  const parsed = corpoSchema.safeParse(letta.corpo);
  if (!parsed.success) return NextResponse.json({ errore: "Dati non validi" }, { status: 400 });
  const { richiesta: r, piano, giorno, pasto } = parsed.data;
  const vecchio = piano.giorni[giorno]?.pasti[pasto];
  if (!vecchio) return NextResponse.json({ errore: "Pasto inesistente" }, { status: 400 });
  const { obiettivo, limite } = obiettivoDa(r);
  const chiave = req.headers.get("x-chiave-ia");
  const scelte = scelteDaIntestazione(chiave?.trim() ? req.headers.get("x-modelli") : null);

  try {
    // Con frequenze obbligatorie il nuovo pasto deve mantenerle: se non lo fa si chiede di nuovo (massimo 3 volte in tutto).
    const obbligo = r.frequenzeTassative === true && r.frequenze.length > 0;
    const vincoli = obbligo
      ? "Frequenze OBBLIGATORIE, il nuovo pasto deve rispettarle: " + r.frequenze.map((f) => {
          const c = f.alimento.trim().toLowerCase();
          return giorniAttesi(f.volteSettimana, r.giorni) === 0 || !pastoHa(vecchio, c) ? `NON deve contenere "${f.alimento}"` : `DEVE contenere "${f.alimento}"`;
        }).join("; ") + "."
      : "";
    // Mai lo stesso alimento due volte nello stesso giorno (nel limite del possibile): l'IA conosce cosa c'è già negli altri pasti.
    const giaNelGiorno = [...new Set(piano.giorni[giorno].pasti.filter((_, i) => i !== pasto).flatMap((p) => [...alimentiDelPasto(p)]))];
    const giaNelPiano = [...new Set(piano.giorni.flatMap((g) => g.pasti.map((p) => p.nome)))];
    const nonRipetere = (giaNelGiorno.length ? `Nello stesso giorno ci sono già questi alimenti, non ripeterli: ${giaNelGiorno.join(", ")}. ` : "") +
      (giaNelPiano.length ? `Mai lo stesso pasto due volte nella settimana: non usare nessuno di questi piatti già presenti: ${giaNelPiano.join("; ")}.` : "");
    let uso: Consumo = { input: 0, output: 0 }, nuovo: Awaited<ReturnType<typeof sostituisciPasto>>["pasto"] | null = null;
    let aggiornato = piano;
    let evita = "";
    for (let t = 0; t < 3 && !nuovo; t++) {
      const x = await sostituisciPasto(r, obiettivo, vecchio, piano.giorni[giorno].nome, chiave ?? "", scelte, `${vincoli} ${nonRipetere} ${evita}`.replace(/\s+/g, " ").trim());
      uso = sommaConsumo(uso, x.uso);
      const prova = sostituisciPastoNelPiano(piano, giorno, pasto, x.pasto);
      // Si accetta se l'obbligo regge; o se il piano non lo rispettava già prima (per esempio per una modifica dell'utente).
      const regge = !obbligo || frequenzeRispettate(prova, r.frequenze, r.giorni) || !frequenzeRispettate(piano, r.frequenze, r.giorni);
      // Il piatto deve anche essere sensato (una sola fonte proteica, nome veritiero...): altrimenti si chiede di nuovo, e all'ultimo tentativo si accetta con l'avviso.
      const difetti = [
        ...valutaPasto(x.pasto, piano.giorni[giorno].nome).filter((a) => a.gravita !== "info").map((a) => a.testo),
        ...(piano.giorni.flatMap((g, gi) => g.pasti.filter((_, pi) => !(gi === giorno && pi === pasto))).some((o) => pastiUguali(o, x.pasto)) ? [`«${x.pasto.nome}» è già presente nel piano`] : []),
        ...alimentiRipetuti(prova.giorni[giorno]).filter((a) => a.gruppo).map((a) => `«${a.alimento}» è già in un altro pasto dello stesso giorno`),
      ];
      if (regge && (difetti.length === 0 || t === 2)) { nuovo = x.pasto; aggiornato = prova; }
      else if (difetti.length) evita = `Il piatto proposto aveva questi problemi, evitali: ${difetti.join("; ")}.`;
    }
    if (!nuovo)
      return NextResponse.json({ errore: "Non trovo un pasto alternativo che rispetti le frequenze obbligatorie: riprova o modificalo tu.", consumo: uso }, { status: 409 });
    return NextResponse.json({
      piano: aggiornato, avvisi: analizzaPiano(aggiornato, r, obiettivo, limite),
      spesa: listaSpesa(aggiornato, r.ingredienti), consumo: uso, consumi: { piano: { ...uso, modello: modello("piano", process.env, scelte) } },
    });
  } catch (e) {
    if (e instanceof ChiaveMancante)
      return NextResponse.json({ errore: "Inserisci la tua chiave IA nelle impostazioni dell'app." }, { status: 401 });
    if (e instanceof ChiaveNonValida || e instanceof Anthropic.AuthenticationError)
      return NextResponse.json({ errore: "Chiave IA non valida. Controllala e riprova." }, { status: 401 });
    if (e instanceof RispostaTroncata)
      return NextResponse.json({ errore: "La risposta è stata tagliata: riprova." }, { status: 502 });
    if (e instanceof ErroreRisposta)
      return NextResponse.json({ errore: "La risposta dell'IA non era utilizzabile: riprova." }, { status: 502 });
    return NextResponse.json({ errore: "Errore nella sostituzione del pasto." }, { status: 502 });
  }
}
