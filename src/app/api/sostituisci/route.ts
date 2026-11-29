import { NextResponse } from "next/server";
import { z } from "zod";
import { pianoSchema, richiestaSchema } from "@/lib/schema";
import { analizzaPiano } from "@/lib/bilancio";
import { obiettivoDa } from "@/lib/calcolo";
import { ChiaveMancante, ChiaveNonValida, ErroreRisposta, RispostaTroncata, sostituisciPasto } from "@/lib/ia";
import Anthropic from "@anthropic-ai/sdk";
import { modello, scelteDaIntestazione } from "@/lib/modelli";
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
  const chiave = req.headers.get("x-chiave-ia");
  const scelte = scelteDaIntestazione(req.headers.get("x-modelli"));

  try {
    const { pasto: nuovo, uso } = await sostituisciPasto(r, obiettivo, vecchio, piano.giorni[giorno].nome, chiave ?? "", scelte);
    const aggiornato = sostituisciPastoNelPiano(piano, giorno, pasto, nuovo);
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
