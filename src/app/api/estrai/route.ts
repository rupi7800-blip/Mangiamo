import { NextResponse } from "next/server";
import { leggiRichiesta } from "@/lib/protezione";
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { modello, scelteDaIntestazione } from "@/lib/modelli";
import { ChiaveMancante, ChiaveNonValida, MAX_TESTO_ESTRAZIONE, RispostaTroncata, descriviAlimenti, estraiAlimenti } from "@/lib/ia";

const corpoSchema = z.object({ testo: z.string().trim().min(1).max(MAX_TESTO_ESTRAZIONE) });

/** Legge un testo libero ("due uova e 150 g di yogurt greco") con il modello economico. */
export async function POST(req: Request) {
  const letta = await leggiRichiesta(req);
  if ("risposta" in letta) return letta.risposta;
  const parsed = corpoSchema.safeParse(letta.corpo);
  if (!parsed.success) return NextResponse.json({ errore: `Scrivi da 1 a ${MAX_TESTO_ESTRAZIONE} caratteri.` }, { status: 400 });
  try {
    const scelte = scelteDaIntestazione((req.headers.get("x-chiave-ia") ?? "").trim() ? req.headers.get("x-modelli") : null);
    const { alimenti, uso } = await estraiAlimenti(parsed.data.testo, req.headers.get("x-chiave-ia") ?? "", scelte);
    return NextResponse.json({
      alimenti, ingredienti: descriviAlimenti(alimenti), consumo: uso,
      consumi: { estrazione: { ...uso, modello: modello("estrazione", process.env, scelte) } },
    });
  } catch (e) {
    if (e instanceof ChiaveMancante)
      return NextResponse.json({ errore: "Inserisci la tua chiave IA nelle impostazioni dell'app." }, { status: 401 });
    if (e instanceof ChiaveNonValida || e instanceof Anthropic.AuthenticationError)
      return NextResponse.json({ errore: "Chiave IA non valida. Controllala e riprova." }, { status: 401 });
    if (e instanceof RispostaTroncata) return NextResponse.json({ errore: "Testo troppo lungo: scrivine meno." }, { status: 502 });
    return NextResponse.json({ errore: "Non sono riuscito a leggere gli alimenti." }, { status: 502 });
  }
}
