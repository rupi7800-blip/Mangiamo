import { NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { richiestaSchema } from "@/lib/schema";
import { analizzaPiano, type Avviso } from "@/lib/bilancio";
import { obiettivoDa } from "@/lib/calcolo";
import { ChiaveMancante, ChiaveNonValida, RispostaTroncata, generaPiano, revisionePiano } from "@/lib/ia";
import { casoComplesso, modello, sommaConsumo, type Consumo } from "@/lib/modelli";
import { listaSpesa } from "@/lib/spesa";

const MAX_TENTATIVI = 3;
export const NOTA = "Indicazioni generali, non sostituiscono il parere di medico o dietista.";

export async function POST(req: Request) {
  const parsed = richiestaSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success)
    return NextResponse.json({ errore: "Dati non validi", dettagli: parsed.error.flatten() }, { status: 400 });
  const r = parsed.data;
  const { obiettivo, limite } = obiettivoDa(r);
  const chiave = req.headers.get("x-chiave-ia") ?? "";

  try {
    let consumo: Consumo = { input: 0, output: 0 };
    let { piano, uso } = await generaPiano(r, obiettivo, [], chiave);
    consumo = sommaConsumo(consumo, uso);
    let avvisi = analizzaPiano(piano, r, obiettivo, limite);
    // Se ci sono squilibri, l'IA corregge il piano (massimo 3 tentativi in tutto).
    for (let t = 1; t < MAX_TENTATIVI && avvisi.some((a) => a.gravita !== "info"); t++) {
      ({ piano, uso } = await generaPiano(r, obiettivo, avvisi, chiave));
      consumo = sommaConsumo(consumo, uso);
      avvisi = analizzaPiano(piano, r, obiettivo, limite);
    }

    // Revisione con il modello più accurato, solo per i casi complessi.
    let revisione = false;
    if (casoComplesso(r)) {
      try {
        const rev = await revisionePiano(r, piano, chiave);
        consumo = sommaConsumo(consumo, rev.uso);
        revisione = true;
        const note: Avviso[] = rev.problemi.map((testo) => ({ gravita: "attenzione", testo: `Revisione: ${testo}` }));
        avvisi = [...avvisi, ...note];
      } catch (e) {
        if (e instanceof ChiaveMancante || e instanceof ChiaveNonValida) throw e;
        avvisi = [...avvisi, { gravita: "info", testo: "La revisione finale non è stata possibile: controlla il piano con attenzione." }];
      }
    }

    return NextResponse.json({
      obiettivo, calorieAutomatiche: r.kcalManuali === undefined, piano, avvisi,
      spesa: listaSpesa(piano, r.ingredienti), nota: NOTA,
      consumo, modelli: { piano: modello("piano"), ...(revisione ? { revisione: modello("revisione") } : {}) },
    });
  } catch (e) {
    if (e instanceof ChiaveMancante)
      return NextResponse.json({ errore: "Inserisci la tua chiave IA nelle impostazioni dell'app." }, { status: 401 });
    if (e instanceof ChiaveNonValida || e instanceof Anthropic.AuthenticationError)
      return NextResponse.json({ errore: "Chiave IA non valida. Controllala e riprova." }, { status: 401 });
    if (e instanceof RispostaTroncata)
      return NextResponse.json({ errore: "Il piano è troppo lungo: riduci i giorni o i pasti e riprova." }, { status: 502 });
    return NextResponse.json({ errore: "Errore nella generazione del piano." }, { status: 502 });
  }
}
