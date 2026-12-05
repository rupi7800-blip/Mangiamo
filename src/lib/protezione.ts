import { NextResponse } from "next/server";

/** Dimensione massima del corpo di una richiesta (un piano di 7 giorni pesa poche decine di KB). */
export const MAX_CORPO_BYTES = 400_000;
const RICHIESTE_AL_MINUTO = Number(process.env.MANGIAMO_LIMITE_RICHIESTE) > 0 ? Number(process.env.MANGIAMO_LIMITE_RICHIESTE) : 30;
const RICHIESTE_CHIAVE_SERVER = Number(process.env.MANGIAMO_LIMITE_CHIAVE_SERVER) > 0 ? Number(process.env.MANGIAMO_LIMITE_CHIAVE_SERVER) : 5;
/** Tetto per ora, per tutti insieme, alle richieste fatte con la chiave del server: anche con indirizzi falsi, la spesa ha un limite. */
const TETTO_CHIAVE_SERVER_ORARIO = Number(process.env.MANGIAMO_TETTO_CHIAVE_SERVER) > 0 ? Number(process.env.MANGIAMO_TETTO_CHIAVE_SERVER) : 60;
const MAX_VOCI = 5000;

// Finestre scorrevoli per indirizzo, in memoria: bastano a fermare abusi su una singola istanza.
const finestre = new Map<string, number[]>();
export const azzeraLimiti = () => finestre.clear();

function entro(chiave: string, massimo: number, finestraMs: number, adesso = Date.now()): boolean {
  const recenti = (finestre.get(chiave) ?? []).filter((t) => adesso - t < finestraMs);
  const ok = recenti.length < massimo;
  if (ok) recenti.push(adesso);
  finestre.delete(chiave); finestre.set(chiave, recenti); // le più recenti in fondo
  // La memoria ha un tetto: se si riempie (indirizzi inventati a raffica) si scartano le voci più vecchie.
  if (finestre.size > MAX_VOCI) for (const k of finestre.keys()) { finestre.delete(k); if (finestre.size <= MAX_VOCI * 0.8) break; }
  return ok;
}

/**
 * Indirizzo di chi chiama. Si usa quello che mette il proxy dell'hosting (x-real-ip, o l'ULTIMO valore di x-forwarded-for, aggiunto dal proxy):
 * il primo valore lo sceglie chi chiama e non è affidabile.
 */
const ipDi = (req: Request) => {
  const catena = (req.headers.get("x-forwarded-for") ?? "").split(",").map((x) => x.trim()).filter(Boolean);
  return (req.headers.get("x-real-ip")?.trim() || catena[catena.length - 1] || "sconosciuto").slice(0, 64);
};

/** Il corpo si legge a pezzi e si interrompe appena supera il limite (anche senza content-length). */
async function leggiTestoLimitato(req: Request, massimo: number): Promise<string | null> {
  if (!req.body) return "";
  const lettore = req.body.getReader(), pezzi: Uint8Array[] = [];
  let totale = 0;
  for (;;) {
    const { done, value } = await lettore.read().catch(() => ({ done: true as const, value: undefined }));
    if (done || !value) break;
    totale += value.byteLength;
    if (totale > massimo) { lettore.cancel().catch(() => {}); return null; }
    pezzi.push(value);
  }
  const tutto = new Uint8Array(totale);
  let o = 0;
  for (const p of pezzi) { tutto.set(p, o); o += p.byteLength; }
  return new TextDecoder().decode(tutto);
}
const rifiuto = (errore: string, status: number, headers?: HeadersInit) => NextResponse.json({ errore }, { status, headers });

/**
 * Controlli comuni a tutte le API che usano l'IA, prima di leggere o usare qualunque dato:
 * stessa origine (un altro sito non può far partire richieste dal browser di un utente), contenuto JSON,
 * dimensione massima, frequenza delle richieste per indirizzo (più stretta se si userebbe la chiave di riserva del server).
 */
export async function leggiRichiesta(req: Request, massimoBytes = MAX_CORPO_BYTES): Promise<{ corpo: unknown } | { risposta: NextResponse }> {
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
  if (senzaChiaveUtente && (!entro(`server:${ip}`, RICHIESTE_CHIAVE_SERVER, 600_000) || !entro("server:tutti", TETTO_CHIAVE_SERVER_ORARIO, 3_600_000)))
    return { risposta: rifiuto("Troppe richieste: riprova più tardi.", 429, { "retry-after": "600" }) };

  const dichiarata = Number(req.headers.get("content-length"));
  if (Number.isFinite(dichiarata) && dichiarata > massimoBytes) return { risposta: rifiuto("Richiesta troppo grande.", 413) };
  const testo = await leggiTestoLimitato(req, massimoBytes);
  if (testo === null) return { risposta: rifiuto("Richiesta troppo grande.", 413) };
  try { return { corpo: JSON.parse(testo) }; } catch { return { corpo: null }; }
}
