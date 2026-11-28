import { NextResponse } from "next/server";
import { richiestaSchema } from "@/lib/schema";
import { calcolaMacro, fabbisognoKcal } from "@/lib/nutrition";
import { limiteProteineG, ripartizioneFinale } from "@/lib/profili";
import { analizzaPiano } from "@/lib/bilancio";
import { ChiaveMancante, generaPiano } from "@/lib/ia";

const MAX_TENTATIVI = 3;

export async function POST(req: Request) {
  const parsed = richiestaSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success)
    return NextResponse.json({ errore: "Dati non validi", dettagli: parsed.error.flatten() }, { status: 400 });
  const r = parsed.data;

  const kcal = r.kcalManuali ?? fabbisognoKcal(r.profilo);
  const obiettivo = calcolaMacro(kcal, ripartizioneFinale(r));
  const limite = limiteProteineG(r);

  try {
    let piano = await generaPiano(r, obiettivo);
    let avvisi = analizzaPiano(piano, r, obiettivo, limite);
    // Se ci sono squilibri, l'IA corregge il piano (massimo 3 tentativi in tutto).
    for (let t = 1; t < MAX_TENTATIVI && avvisi.some((a) => a.gravita !== "info"); t++) {
      piano = await generaPiano(r, obiettivo, avvisi);
      avvisi = analizzaPiano(piano, r, obiettivo, limite);
    }
    return NextResponse.json({
      obiettivo, calorieAutomatiche: r.kcalManuali === undefined, piano, avvisi,
      nota: "Indicazioni generali, non sostituiscono il parere di medico o dietista.",
    });
  } catch (e) {
    if (e instanceof ChiaveMancante)
      return NextResponse.json({ errore: "Servizio IA non configurato (manca ANTHROPIC_API_KEY)." }, { status: 503 });
    return NextResponse.json({ errore: "Errore nella generazione del piano." }, { status: 502 });
  }
}
