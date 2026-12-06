import { NextResponse } from "next/server";
import { z } from "zod";
import { leggiRichiesta } from "@/lib/protezione";
import { prendi } from "@/lib/prendi-web";
import { FONTI, MAX_RICERCA, cerca, pulisciRicerca } from "@/lib/ricerca";

const corpoSchema = z.object({
  q: z.string().trim().min(2).max(MAX_RICERCA),
  fonti: z.array(z.enum(FONTI.map((f) => f.id) as [string, ...string[]])).min(1).max(FONTI.length),
});

/** Cerca alimenti, ricette e schede su siti e banche dati gratuiti. Parte solo la parola cercata: nessun dato personale. */
export async function POST(req: Request) {
  const letta = await leggiRichiesta(req, 2_000);
  if ("risposta" in letta) return letta.risposta;
  const parsed = corpoSchema.safeParse(letta.corpo);
  if (!parsed.success) return NextResponse.json({ errore: `Scrivi da 2 a ${MAX_RICERCA} caratteri e scegli almeno una fonte.` }, { status: 400 });
  const q = pulisciRicerca(parsed.data.q);
  if (q.length < 2) return NextResponse.json({ errore: "Scrivi cosa cercare." }, { status: 400 });
  const r = await cerca(q, parsed.data.fonti as never, prendi);
  return NextResponse.json(r);
}
