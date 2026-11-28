import { NextResponse } from "next/server";
import { z } from "zod";
import { pianoSchema, richiestaSchema } from "@/lib/schema";
import { analizzaPiano } from "@/lib/bilancio";
import { obiettivoDa } from "@/lib/calcolo";
import { ChiaveMancante, sostituisciPasto } from "@/lib/ia";
import { listaSpesa, sostituisciPastoNelPiano } from "@/lib/spesa";

const corpoSchema = z.object({
  richiesta: richiestaSchema, piano: pianoSchema,
  giorno: z.number().int().min(0), pasto: z.number().int().min(0),
});

export async function POST(req: Request) {
  const parsed = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ errore: "Dati non validi" }, { status: 400 });
  const { richiesta: r, piano, giorno, pasto } = parsed.data;
  const vecchio = piano.giorni[giorno]?.pasti[pasto];
  if (!vecchio) return NextResponse.json({ errore: "Pasto inesistente" }, { status: 400 });
  const { obiettivo, limite } = obiettivoDa(r);

  try {
    const nuovo = await sostituisciPasto(r, obiettivo, vecchio, piano.giorni[giorno].nome);
    const aggiornato = sostituisciPastoNelPiano(piano, giorno, pasto, nuovo);
    return NextResponse.json({
      piano: aggiornato, avvisi: analizzaPiano(aggiornato, r, obiettivo, limite),
      spesa: listaSpesa(aggiornato, r.ingredienti),
    });
  } catch (e) {
    if (e instanceof ChiaveMancante)
      return NextResponse.json({ errore: "Servizio IA non configurato (manca ANTHROPIC_API_KEY)." }, { status: 503 });
    return NextResponse.json({ errore: "Errore nella sostituzione del pasto." }, { status: 502 });
  }
}
