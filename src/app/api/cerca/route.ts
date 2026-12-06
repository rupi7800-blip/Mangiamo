import { NextResponse } from "next/server";
import { z } from "zod";
import { leggiRichiesta } from "@/lib/protezione";
import { FONTI, MAX_RICERCA, cerca, pulisciRicerca } from "@/lib/ricerca";

const corpoSchema = z.object({
  q: z.string().trim().min(2).max(MAX_RICERCA),
  fonti: z.array(z.enum(FONTI.map((f) => f.id) as [string, ...string[]])).min(1).max(FONTI.length),
});

const TEMPO_MAX_MS = 8000;
const MAX_BYTES = 600_000;
const CACHE = new Map<string, { quando: number; json: unknown }>();
const DURATA_CACHE_MS = 10 * 60_000;

/** Scarica un indirizzo ammesso (https, host fisso), con tempo massimo e dimensione massima; le risposte uguali si ricordano 10 minuti. */
async function prendi(url: string): Promise<unknown> {
  const u = new URL(url);
  if (u.protocol !== "https:" || !["world.openfoodfacts.org", "www.themealdb.com", "it.wikipedia.org"].includes(u.hostname)) throw new Error("Indirizzo non ammesso");
  const ricordata = CACHE.get(url);
  if (ricordata && Date.now() - ricordata.quando < DURATA_CACHE_MS) return ricordata.json;
  const scarica = () => fetch(url, { signal: AbortSignal.timeout(TEMPO_MAX_MS), redirect: "error", headers: { "user-agent": "Mangiamo/1.0 (app di piani alimentari familiari)", accept: "application/json" } });
  let r = await scarica();
  // I siti gratuiti ogni tanto sono sovraccarichi (503) o chiedono di rallentare (429): un solo secondo tentativo, poco dopo.
  if (r.status === 503 || r.status === 429) { await new Promise((ok) => setTimeout(ok, 900)); r = await scarica(); }
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const testo = await r.text();
  if (testo.length > MAX_BYTES) throw new Error("Risposta troppo grande");
  const json = JSON.parse(testo);
  if (CACHE.size > 200) CACHE.clear();
  CACHE.set(url, { quando: Date.now(), json });
  return json;
}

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
