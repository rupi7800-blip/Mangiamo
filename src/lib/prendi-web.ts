/** Scarica un indirizzo ammesso dal server, con tempo massimo, dimensione massima e memoria di 10 minuti. */
const TEMPO_MAX_MS = 8000;
const MAX_BYTES = 600_000;
const CACHE = new Map<string, { quando: number; json: unknown }>();
const DURATA_CACHE_MS = 10 * 60_000;

/** Scarica un indirizzo ammesso (https, host fisso), con tempo massimo e dimensione massima; le risposte uguali si ricordano 10 minuti. */
export async function prendi(url: string): Promise<unknown> {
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

