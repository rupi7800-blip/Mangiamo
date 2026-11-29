import { NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { richiestaSchema } from "@/lib/schema";
import { analizzaPiano, type Avviso } from "@/lib/bilancio";
import { obiettivoDa } from "@/lib/calcolo";
import { ChiaveMancante, ChiaveNonValida, ErroreRisposta, RispostaTroncata, generaPiano, revisionePiano } from "@/lib/ia";
import { casoComplesso, modello, scelteDaIntestazione, sommaConsumo, type Consumi, type Consumo } from "@/lib/modelli";
import { listaSpesa } from "@/lib/spesa";
import { rispettaFrequenze } from "@/lib/frequenze";

const MAX_TENTATIVI = 3;
export const NOTA = "Indicazioni generali, non sostituiscono il parere di medico o dietista.";

export async function POST(req: Request) {
  const parsed = richiestaSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success)
    return NextResponse.json({ errore: "Dati non validi", dettagli: parsed.error.flatten() }, { status: 400 });
  const r = parsed.data;
  const { obiettivo, limite } = obiettivoDa(r);
  const chiave = req.headers.get("x-chiave-ia") ?? "";
  const scelte = scelteDaIntestazione(req.headers.get("x-modelli"));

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

    // Frequenze obbligatorie: il piano che consegniamo le rispetta sempre. Se l'IA non l'ha fatto, i pasti si riorganizzano.
    if (r.frequenzeTassative && r.frequenze.length) {
      const g = rispettaFrequenze(piano, r.frequenze, r.giorni);
      if (!g.rispettato)
        return NextResponse.json({
          errore: "Non riesco a rispettare insieme le frequenze obbligatorie: controlla che non siano in contraddizione (per esempio lo stesso alimento sia in 3 giorni sia mai).",
          consumo,
        }, { status: 422 });
      if (g.modificato) {
        piano = g.piano;
        avvisi = [...analizzaPiano(piano, r, obiettivo, limite), ...g.note.map((testo): Avviso => ({ gravita: "info", testo }))];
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
      obiettivo, calorieAutomatiche: r.kcalManuali === undefined, piano, avvisi,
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
