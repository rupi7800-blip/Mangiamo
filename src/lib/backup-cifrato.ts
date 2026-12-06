import { derivaChiave, cifra, decifra, ErroreCifratura, èCifrato } from "./cifratura";

/**
 * Parte generica dei file di backup (senza dipendenze dai dati dell'app, così la usa anche l'anteprima):
 * formato del file, cifratura con una frase, nomi dei file e copie da tenere.
 */
export const FORMATO_BACKUP = "mangiamo-backup";
export const VERSIONE_BACKUP = 1;
export const MAX_BYTE_BACKUP = 25_000_000;
export const COPIE_DA_TENERE = 10;
export const CARTELLA_BACKUP = "Mangiamo-backup";

export type FileBackup = { formato: typeof FORMATO_BACKUP; versione: number; creato: string; sale: string; dati: string };

export class ErroreBackup extends Error {}

const contesto = (versione: number) => `${FORMATO_BACKUP}:${versione}`;
export const èOggetto = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);

/** Sale casuale per la chiave del backup (non è segreto: sta nel file). */
export function nuovoSale(): string {
  const b = globalThis.crypto.getRandomValues(new Uint8Array(16));
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}
export const èSaleValido = (s: unknown): s is string => typeof s === "string" && /^[0-9a-f]{32}$/.test(s);

export const chiaveDaFrase = (frase: string, sale: string) => derivaChiave(frase, `backup:${sale}`);

/** Il file di backup (JSON) con dei dati qualsiasi, cifrati con la chiave data. */
export async function creaFileCifrato(dati: unknown, chiave: CryptoKey, sale: string, quando = new Date()): Promise<string> {
  const f: FileBackup = { formato: FORMATO_BACKUP, versione: VERSIONE_BACKUP, creato: quando.toISOString(), sale, dati: await cifra(JSON.stringify(dati), chiave, contesto(VERSIONE_BACKUP)) };
  return JSON.stringify(f);
}
/** Legge l'intestazione senza decifrare (per sapere con quale sale e quando è stato creato). */
export function intestazioneBackup(testo: string): FileBackup {
  if (testo.length > MAX_BYTE_BACKUP) throw new ErroreBackup("Il file è troppo grande per essere un backup di Mangiamo.");
  let o: unknown;
  try { o = JSON.parse(testo); } catch { throw new ErroreBackup("Il file non è un backup di Mangiamo (non è leggibile)."); }
  if (!èOggetto(o) || o.formato !== FORMATO_BACKUP) throw new ErroreBackup("Il file non è un backup di Mangiamo.");
  if (typeof o.versione !== "number" || o.versione > VERSIONE_BACKUP) throw new ErroreBackup("Il backup è stato fatto da una versione più nuova dell'app: aggiorna l'app e riprova.");
  if (!èSaleValido(o.sale) || !èCifrato(o.dati) || typeof o.creato !== "string") throw new ErroreBackup("Il file di backup è danneggiato.");
  return o as unknown as FileBackup;
}

/** Decifra un backup e restituisce i dati così come sono (senza controllarne la forma). */
export async function apriFileCifrato(testo: string, chiaveOFrase: CryptoKey | string): Promise<{ dati: unknown; creato: string }> {
  const f = intestazioneBackup(testo);
  const chiave = typeof chiaveOFrase === "string" ? await chiaveDaFrase(chiaveOFrase, f.sale) : chiaveOFrase;
  let chiaro: string;
  try { chiaro = await decifra(f.dati, chiave, contesto(f.versione)); }
  catch (e) { throw new ErroreBackup(e instanceof ErroreCifratura ? "Frase sbagliata, oppure il file è stato modificato." : "Non riesco a leggere il backup."); }
  try { return { dati: JSON.parse(chiaro), creato: f.creato }; } catch { throw new ErroreBackup("Il contenuto del backup è danneggiato."); }
}

const due = (n: number) => String(n).padStart(2, "0");
/** «mangiamo-backup-2026-12-06-1730.json» (ora locale): si ordinano per nome come per data. */
export const nomeFileBackup = (d = new Date()) =>
  `mangiamo-backup-${d.getFullYear()}-${due(d.getMonth() + 1)}-${due(d.getDate())}-${due(d.getHours())}${due(d.getMinutes())}.json`;
export const èNomeBackup = (n: string) => /^mangiamo-backup-\d{4}-\d{2}-\d{2}-\d{4}\.json$/.test(n);
/** Nomi dei backup da cancellare: restano solo i più recenti. */
export const daCancellare = (nomi: string[], tieni = COPIE_DA_TENERE): string[] =>
  nomi.filter(èNomeBackup).sort().reverse().slice(Math.max(1, tieni));
export const ultimoBackup = (nomi: string[]): string | null => nomi.filter(èNomeBackup).sort().at(-1) ?? null;
