import { NextResponse } from "next/server";

/** Dimensione massima del corpo di una richiesta (un piano di 7 giorni pesa poche decine di KB). */
export const MAX_CORPO_BYTES = 400_000;
const RICHIESTE_AL_MINUTO = Number(process.env.MANGIAMO_LIMITE_RICHIESTE) > 0 ? Number(process.env.MANGIAMO_LIMITE_RICHIESTE) : 30;
const RICHIESTE_CHIAVE_SERVER = Number(process.env.MANGIAMO_LIMITE_CHIAVE_SERVER) > 0 ? Number(process.env.MANGIAMO_LIMITE_CHIAVE_SERVER) : 5;

// Finestre scorrevoli per indirizzo, in memoria: bastano a fermare abusi su una singola istanza.
const finestre = new Map<string, number[]>();
export const azzeraLimiti = () => finestre.clear();

function entro(chiave: string, massimo: number, finestraMs: number, adesso = Date.now()): boolean {
  const recenti = (finestre.get(chiave) ?? []).filter((t) => adesso - t < finestraMs);
  const ok = recenti.length < massimo;
  if (ok) recenti.push(adesso);
  finestre.set(chiave, recenti);
  if (finestre.size > 5000) for (const [k, v] of finestre) if (!v.length || adesso - v[v.length - 1] > finestraMs * 10) finestre.delete(k);
  return ok;
}

const ipDi = (req: Request) => (req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "sconosciuto").slice(0, 64);
const rifiuto = (errore: string, status: number, headers?: HeadersInit) => NextResponse.json({ errore }, { status, headers });

/**
 * Controlli comuni a tutte le API che usano l'IA, prima di leggere o usare qualunque dato:
 * stessa origine (un altro sito non può far partire richieste dal browser di un utente), contenuto JSON,
 * dimensione massima, frequenza delle richieste per indirizzo (più stretta se si userebbe la chiave di riserva del server).
 */
export async function leggiRichiesta(req: Request): Promise<{ corpo: unknown } | { risposta: NextResponse }> {
  const origine = req.headers.get("origin");
  if (origine) {
    let ok = false;
    try { ok = new URL(origine).host === (req.headers.get("host") ?? new URL(req.url).host); } catch { ok = false; }
    if (!ok) return { risposta: rifiuto("Richiesta non consentita.", 403) };
  }
  const sito = req.headers.get("sec-fetch-site");
  if (sito && sito !== "same-origin" && sito !== "none") return { risposta: rifiuto("Richiesta non consentita.", 403) };
  if (!(req.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) return { risposta: rifiuto("Formato non supportato.", 415) };

  const ip = ipDi(req);
  if (!entro(`ip:${ip}`, RICHIESTE_AL_MINUTO, 60_000)) return { risposta: rifiuto("Troppe richieste: riprova tra un minuto.", 429, { "retry-after": "60" }) };
  const senzaChiaveUtente = !(req.headers.get("x-chiave-ia") ?? "").trim();
  if (senzaChiaveUtente && !entro(`server:${ip}`, RICHIESTE_CHIAVE_SERVER, 600_000)) return { risposta: rifiuto("Troppe richieste: riprova più tardi.", 429, { "retry-after": "600" }) };

  const dichiarata = Number(req.headers.get("content-length"));
  if (Number.isFinite(dichiarata) && dichiarata > MAX_CORPO_BYTES) return { risposta: rifiuto("Richiesta troppo grande.", 413) };
  const testo = await req.text().catch(() => "");
  if (new TextEncoder().encode(testo).length > MAX_CORPO_BYTES) return { risposta: rifiuto("Richiesta troppo grande.", 413) };
  try { return { corpo: JSON.parse(testo) }; } catch { return { corpo: null }; }
}
