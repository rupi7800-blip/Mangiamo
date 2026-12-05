import { NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { leggiRichiesta } from "@/lib/protezione";
import { modello, scelteDaIntestazione } from "@/lib/modelli";
import { ChiaveMancante, ChiaveNonValida, RispostaNonValida, RispostaTroncata } from "@/lib/ia";
import { MAX_CORPO_IMPORTAZIONE, importaFile, importazioneSchema } from "@/lib/importa";

/** Legge un file caricato (testo già estratto nel browser, oppure PDF/PNG) e lo trasforma in piani d'esempio, prodotti o alimenti. Il file non viene salvato. */
export async function POST(req: Request) {
  const letta = await leggiRichiesta(req, MAX_CORPO_IMPORTAZIONE);
  if ("risposta" in letta) return letta.risposta;
  const parsed = importazioneSchema.safeParse(letta.corpo);
  if (!parsed.success) return NextResponse.json({ errore: "File non valido o troppo grande." }, { status: 400 });
  try {
    const chiave = req.headers.get("x-chiave-ia") ?? "";
    const scelte = scelteDaIntestazione(chiave.trim() ? req.headers.get("x-modelli") : null);
    const { risultato, uso } = await importaFile(parsed.data, chiave, scelte);
    return NextResponse.json({ risultato, consumo: uso, consumi: { estrazione: { ...uso, modello: modello("estrazione", process.env, scelte) } } });
  } catch (e) {
    if (e instanceof ChiaveMancante) return NextResponse.json({ errore: "Inserisci la tua chiave IA nella sezione «Modelli e consumi»." }, { status: 401 });
    if (e instanceof ChiaveNonValida || e instanceof Anthropic.AuthenticationError)
      return NextResponse.json({ errore: "Chiave IA non valida. Controllala e riprova." }, { status: 401 });
    if (e instanceof RispostaTroncata) return NextResponse.json({ errore: "Il file è troppo lungo per essere letto per intero: caricane uno più corto." }, { status: 502 });
    if (e instanceof RispostaNonValida) return NextResponse.json({ errore: "Non sono riuscito a interpretare il contenuto del file." }, { status: 502 });
    return NextResponse.json({ errore: "Non sono riuscito a leggere il file." }, { status: 502 });
  }
}
