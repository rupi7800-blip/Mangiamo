import { CARTELLA_BACKUP, daCancellare, èNomeBackup, ultimoBackup } from "./backup-cifrato";

/**
 * Cartella di destinazione dei backup sul dispositivo, tramite l'accesso alle cartelle del browser (File System Access API).
 * Funziona su Chrome, Edge e simili (computer e Android); altrove (Safari, Firefox, iPhone) resta il download del file.
 * L'app può leggere e scrivere SOLO nella cartella che l'utente sceglie, e solo dopo il suo consenso.
 */
type Cartella = {
  name: string;
  getDirectoryHandle(n: string, o?: { create?: boolean }): Promise<Cartella>;
  getFileHandle(n: string, o?: { create?: boolean }): Promise<{ getFile(): Promise<File>; createWritable(): Promise<{ write(d: string): Promise<void>; close(): Promise<void> }> }>;
  removeEntry(n: string): Promise<void>;
  keys(): AsyncIterable<string>;
  queryPermission?(o: { mode: "readwrite" }): Promise<PermissionState>;
  requestPermission?(o: { mode: "readwrite" }): Promise<PermissionState>;
};
export type Destinazione = { cartella: Cartella; scelta: string };

export const cartellaSupportata = (): boolean => typeof window !== "undefined" && typeof (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker === "function";

const DB = "mangiamo-backup", NEGOZIO = "impostazioni";
function apri(): Promise<IDBDatabase> {
  return new Promise((ok, no) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(NEGOZIO);
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });
}
async function op<T>(modo: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await apri();
  try { return await new Promise<T>((ok, no) => { const r = f(db.transaction(NEGOZIO, modo).objectStore(NEGOZIO)); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); }
  finally { db.close(); }
}
export const leggiImpostazione = async <T,>(nome: string): Promise<T | null> => { try { return ((await op("readonly", (s) => s.get(nome))) as T | undefined) ?? null; } catch { return null; } };
export const scriviImpostazione = async (nome: string, v: unknown): Promise<boolean> => { try { await op<unknown>("readwrite", (s) => (v === null ? s.delete(nome) : s.put(v, nome)) as IDBRequest<unknown>); return true; } catch { return false; } };

/** Esito della scelta: la cartella, oppure il motivo per cui non è stata scelta. */
export type SceltaCartella = { ok: true; destinazione: Destinazione } | { ok: false; motivo: "annullato" | "protetta" | "bloccato" | "errore" };

/** Fa scegliere una cartella e vi crea «Mangiamo-backup». Richiede un clic dell'utente. */
export async function scegliCartella(): Promise<SceltaCartella> {
  let sceltaDir: Cartella;
  try {
    sceltaDir = await (window as unknown as { showDirectoryPicker(o: object): Promise<Cartella> }).showDirectoryPicker({ id: "mangiamo-backup", mode: "readwrite", startIn: "documents" });
  } catch (e) {
    const n = (e as { name?: string })?.name;
    if (n === "AbortError") return { ok: false, motivo: "annullato" };
    if (n === "SecurityError") return { ok: false, motivo: window.self !== window.top ? "bloccato" : "protetta" };
    return { ok: false, motivo: "errore" };
  }
  try {
    const cartella = await sceltaDir.getDirectoryHandle(CARTELLA_BACKUP, { create: true });
    const d = { cartella, scelta: sceltaDir.name };
    await scriviImpostazione("cartella", d);
    return { ok: true, destinazione: d };
  } catch { return { ok: false, motivo: "errore" }; }
}
export const cartellaSalvata = (): Promise<Destinazione | null> => leggiImpostazione<Destinazione>("cartella");

/** Stato del permesso senza disturbare l'utente. */
export async function permesso(d: Destinazione): Promise<PermissionState> {
  try { return (await d.cartella.queryPermission?.({ mode: "readwrite" })) ?? "prompt"; } catch { return "denied"; }
}
/** Richiede di nuovo il permesso (solo da un clic). */
export async function richiediPermesso(d: Destinazione): Promise<boolean> {
  try { return (await d.cartella.requestPermission?.({ mode: "readwrite" })) === "granted"; } catch { return false; }
}

/** Scrive il backup e toglie le copie più vecchie. */
export async function scriviBackup(d: Destinazione, nome: string, testo: string): Promise<void> {
  const f = await d.cartella.getFileHandle(nome, { create: true });
  const w = await f.createWritable(); await w.write(testo); await w.close();
  const nomi: string[] = []; for await (const n of d.cartella.keys()) nomi.push(n);
  for (const vecchio of daCancellare(nomi)) { try { await d.cartella.removeEntry(vecchio); } catch {} }
}
/** Testo dell'ultimo backup nella cartella, oppure null. */
export async function leggiUltimoBackup(d: Destinazione): Promise<{ nome: string; testo: string } | null> {
  const nomi: string[] = []; for await (const n of d.cartella.keys()) if (èNomeBackup(n)) nomi.push(n);
  const nome = ultimoBackup(nomi); if (!nome) return null;
  return { nome, testo: await (await (await d.cartella.getFileHandle(nome)).getFile()).text() };
}

/** Per i browser senza accesso alle cartelle: il file va nei Download. */
export function scaricaFile(nome: string, testo: string): void {
  const url = URL.createObjectURL(new Blob([testo], { type: "application/json" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: nome });
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
