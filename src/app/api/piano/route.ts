import { NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { richiestaSchema } from "@/lib/schema";
import { analizzaPiano, type Avviso } from "@/lib/bilancio";
import { obiettivoDa } from "@/lib/calcolo";
import { ChiaveMancante, ChiaveNonValida, ErroreRisposta, RispostaTroncata, generaPiano, revisionePiano, rigeneraGiorno } from "@/lib/ia";
import { casoComplesso, modello, scelteDaIntestazione, sommaConsumo, type Consumi, type Consumo } from "@/lib/modelli";
import { listaSpesa } from "@/lib/spesa";
import { descriviObblighi, rispettaFrequenze } from "@/lib/frequenze";
import { verificaGiorno } from "@/lib/giorno";
import { alimentiRipetuti, pastiUguali } from "@/lib/qualita";
import { evitaPiattiRipetuti, separaRipetizioni } from "@/lib/ripetizioni";
import { leggiRichiesta } from "@/lib/protezione";
import { prendi } from "@/lib/prendi-web";
import { ideeDalWeb } from "@/lib/idee-web";
import { servonoSpuntiWeb } from "@/lib/priorita";

const MAX_TENTATIVI = 3;
export const NOTA = "Indicazioni generali, non sostituiscono il parere di medico o dietista.";

export async function POST(req: Request) {
  const letta = await leggiRichiesta(req);
  if ("risposta" in letta) return letta.risposta;
  const parsed = richiestaSchema.safeParse(letta.corpo);
  if (!parsed.success) return NextResponse.json({ errore: "Dati non validi" }, { status: 400 });
  // Le ricette del web le sceglie il server (il browser non può mandarne): servono se la priorità lo chiede o se i dati dell'utente non bastano.
  let r = { ...parsed.data, ideeWeb: [] as string[] };
  let notaWeb = "";
  const piattiFile = new Set((r.pianiEsempio ?? []).flatMap((p) => (p.piatti ?? []).map((x) => x.nome.toLowerCase()))).size;
  if (servonoSpuntiWeb(r.priorita, r.giorni * r.pastiPerGiorno.length, piattiFile, r.archivioAlimenti?.length ?? 0)) {
    const idee = await ideeDalWeb([...(r.archivioAlimenti ?? []).map((a) => a.nome), ...r.ingredienti], prendi);
    r = { ...r, ideeWeb: idee };
    if (!idee.length) notaWeb = "Il web non ha risposto: i pasti mancanti li ha completati l'IA.";
  }
  const { obiettivo, limite } = obiettivoDa(r);
  const chiave = req.headers.get("x-chiave-ia") ?? "";
  // Con la chiave del server i modelli non si scelgono (non si possono scegliere i più costosi a spese del gestore).
  const scelte = scelteDaIntestazione(chiave.trim() ? req.headers.get("x-modelli") : null);

  try {
    let consumo: Consumo = { input: 0, output: 0 };
    let { piano, uso } = await generaPiano(r, obiettivo, [], chiave, scelte);
    let consumoPiano = uso;
    consumo = sommaConsumo(consumo, uso);
    let avvisi = analizzaPiano(piano, r, obiettivo, limite);
    // Se ci sono squilibri, l'IA corregge il piano (massimo 3 tentativi in tutto).
    // Se una correzione fallisce, si tiene l'ultimo piano valido e si avvisa: i token spesi restano contati.
    let correzioneFallita = false;
    // Le frequenze obbligatorie non fanno ripetere l'IA: le garantisce il sistema subito dopo, in modo certo.
    const daCorreggere = () => avvisi.some((a) => a.gravita !== "info" && !a.testo.startsWith("Obbligatorio non rispettato"));
    for (let t = 1; t < MAX_TENTATIVI && daCorreggere(); t++) {
      try {
        const nuovo = await generaPiano(r, obiettivo, avvisi, chiave, scelte);
        consumo = sommaConsumo(consumo, nuovo.uso);
        consumoPiano = sommaConsumo(consumoPiano, nuovo.uso);
        piano = nuovo.piano;
        avvisi = analizzaPiano(piano, r, obiettivo, limite);
      } catch (e) {
        if (e instanceof ChiaveMancante || e instanceof ChiaveNonValida || e instanceof Anthropic.AuthenticationError) throw e;
        if (e instanceof ErroreRisposta) { consumo = sommaConsumo(consumo, e.uso); consumoPiano = sommaConsumo(consumoPiano, e.uso); }
        correzioneFallita = true;
        break;
      }
    }
    if (correzioneFallita)
      avvisi = [...avvisi, { gravita: "info", testo: "Non è stato possibile correggere il piano: sono rimasti gli avvisi qui sopra." }];

    // Frequenze obbligatorie: il piano che consegniamo le rispetta sempre, senza alterare i piatti.
    // 1) si riorganizzano i piatti già presenti; 2) i giorni che restano sbagliati li rifà l'IA con piatti veri; 3) se non basta, errore.
    if (r.frequenzeTassative && r.frequenze.length) {
      let g = rispettaFrequenze(piano, r.frequenze, r.giorni);
      const partenza = piano;
      if (!g.rispettato && g.contraddittorio)
        return NextResponse.json({
          errore: "Le frequenze obbligatorie sono in contraddizione (per esempio lo stesso alimento in 3 giorni e mai): correggile e riprova.",
          consumo,
        }, { status: 422 });
      if (!g.rispettato) {
        piano = g.piano;
        for (const d of g.giorniDaRifare) {
          const altri = piano.giorni.flatMap((x, i) => (i === d ? [] : x.pasti.map((p) => p.nome)));
          let problemi: string[] = [];
          let candidato: (typeof piano.giorni)[number] | null = null, accettato = false;
          for (let t = 0; t < 2; t++) {
            try {
              const x = await rigeneraGiorno(r, obiettivo, piano.giorni[d].nome, g.vincoli[d], altri, problemi, chiave, scelte);
              consumo = sommaConsumo(consumo, x.uso); consumoPiano = sommaConsumo(consumoPiano, x.uso);
              const duri = verificaGiorno(x.giorno, g.vincoli[d], r.pastiPerGiorno, obiettivo.kcal);
              // «Mai lo stesso alimento due volte nel giorno» vale nel limite del possibile: si riprova una volta, poi si accetta il giorno corretto negli altri aspetti.
              const ripetuti = alimentiRipetuti(x.giorno).filter((y) => y.gruppo).map((y) => `«${y.alimento}» compare in più pasti dello stesso giorno (${y.pasti.join(", ")}), usa alimenti diversi`);
              const altriPasti = piano.giorni.flatMap((y, i) => (i === d ? [] : y.pasti));
              for (const pz of x.giorno.pasti) if (altriPasti.some((o) => pastiUguali(o, pz))) ripetuti.push(`«${pz.nome}» è già presente in un altro giorno, proponi un piatto diverso`);
              problemi = [...duri, ...ripetuti];
              if (!duri.length && (!ripetuti.length || t === 1)) { piano = { giorni: piano.giorni.map((y, i) => (i === d ? x.giorno : y)) }; accettato = true; break; }
              if (!duri.length) candidato = x.giorno;
            } catch (e) {
              if (e instanceof ChiaveMancante || e instanceof ChiaveNonValida || e instanceof Anthropic.AuthenticationError) throw e;
              if (e instanceof ErroreRisposta) { consumo = sommaConsumo(consumo, e.uso); consumoPiano = sommaConsumo(consumoPiano, e.uso); }
              problemi = ["la risposta non era utilizzabile"];
            }
          }
          if (!accettato && candidato) { const c = candidato; piano = { giorni: piano.giorni.map((y, i) => (i === d ? c : y)) }; }
        }
        g = rispettaFrequenze(piano, r.frequenze, r.giorni);
      }
      if (!g.rispettato)
        return NextResponse.json({
          errore: "Non sono riuscito a costruire un piano che rispetti tutte le frequenze obbligatorie con piatti sensati. Riprova, oppure riduci gli obblighi o controlla che non siano in contraddizione (per esempio lo stesso alimento in 3 giorni e mai).",
          consumo,
        }, { status: 422 });
      if (g.modificato || piano !== partenza) {
        piano = g.piano;
        avvisi = [...analizzaPiano(piano, r, obiettivo, limite), ...descriviObblighi(piano, r.frequenze, r.giorni).map((testo): Avviso => ({ gravita: "info", testo }))];
      }
    }

    // Regole «mai lo stesso gruppo di alimenti due volte nel giorno» e «mai lo stesso pasto nella settimana»: ciò che l'IA ha lasciato si corregge con piatti interi, senza rompere gli obblighi.
    {
      const obblighi = r.frequenzeTassative ? r.frequenze : [];
      const s = separaRipetizioni(piano, obblighi, r.giorni);
      const e = evitaPiattiRipetuti(s.piano, obblighi, r.giorni);
      if (s.modificato || e.modificato) {
        piano = e.piano;
        avvisi = [...analizzaPiano(piano, r, obiettivo, limite), ...(r.frequenzeTassative && r.frequenze.length ? descriviObblighi(piano, r.frequenze, r.giorni).map((testo): Avviso => ({ gravita: "info", testo })) : [])];
      }
    }

    // Revisione con il modello più accurato, solo per i casi complessi.
    let revisione = false;
    let consumoRevisione: Consumo | undefined;
    if (casoComplesso(r) && scelte.revisione !== "off") {
      try {
        const rev = await revisionePiano(r, piano, chiave, scelte);
        consumo = sommaConsumo(consumo, rev.uso);
        consumoRevisione = rev.uso;
        revisione = true;
        const note: Avviso[] = rev.problemi.map((testo) => ({ gravita: "attenzione", testo: `Revisione: ${testo}` }));
        avvisi = [...avvisi, ...note];
      } catch (e) {
        if (e instanceof ChiaveMancante || e instanceof ChiaveNonValida || e instanceof Anthropic.AuthenticationError) throw e;
        if (e instanceof ErroreRisposta) { consumo = sommaConsumo(consumo, e.uso); consumoRevisione = sommaConsumo(consumoRevisione, e.uso); }
        avvisi = [...avvisi, { gravita: "info", testo: "La revisione finale non è stata possibile: controlla il piano con attenzione." }];
      }
    }

    const consumi: Consumi = {
      piano: { ...consumoPiano, modello: modello("piano", process.env, scelte) },
      ...(consumoRevisione ? { revisione: { ...consumoRevisione, modello: modello("revisione", process.env, scelte) } } : {}),
    };
    return NextResponse.json({
      obiettivo, calorieAutomatiche: r.kcalManuali === undefined, piano, avvisi: notaWeb ? [...avvisi, { gravita: "info", testo: notaWeb } as Avviso] : avvisi,
      spesa: listaSpesa(piano, r.ingredienti), nota: NOTA,
      consumo, consumi,
      modelli: { piano: modello("piano", process.env, scelte), ...(revisione ? { revisione: modello("revisione", process.env, scelte) } : {}) },
    });
  } catch (e) {
    if (e instanceof ChiaveMancante)
      return NextResponse.json({ errore: "Inserisci la tua chiave IA nelle impostazioni dell'app." }, { status: 401 });
    if (e instanceof ChiaveNonValida || e instanceof Anthropic.AuthenticationError)
      return NextResponse.json({ errore: "Chiave IA non valida. Controllala e riprova." }, { status: 401 });
    if (e instanceof RispostaTroncata)
      return NextResponse.json({ errore: "Il piano è troppo lungo: riduci i pasti al giorno e riprova.", consumo: e.uso }, { status: 502 });
    if (e instanceof ErroreRisposta)
      return NextResponse.json({ errore: "La risposta dell'IA non era utilizzabile: riprova.", consumo: e.uso }, { status: 502 });
    return NextResponse.json({ errore: "Errore nella generazione del piano." }, { status: 502 });
  }
}
