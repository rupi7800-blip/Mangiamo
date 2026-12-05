import { cifraturaDisponibile, nuovaChiaveLocale } from "./cifratura";

/**
 * Portachiavi del browser: IndexedDB conserva oggetti CryptoKey NON esportabili. Chi legge i dati del browser
 * (copie di sicurezza, estensioni che leggono localStorage, un altro utente del computer) trova solo testo cifrato.
 */
const DB = "mangiamo-sicurezza", NEGOZIO = "chiavi";

function apri(): Promise<IDBDatabase> {
  return new Promise((ok, no) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(NEGOZIO);
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });
}
async function operazione<T>(modo: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await apri();
  try {
    return await new Promise<T>((ok, no) => { const r = f(db.transaction(NEGOZIO, modo).objectStore(NEGOZIO)); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  } finally { db.close(); }
}

export const portachiaviDisponibile = (): boolean => cifraturaDisponibile() && typeof indexedDB !== "undefined";
export const leggiChiave = async (nome: string): Promise<CryptoKey | null> => ((await operazione("readonly", (s) => s.get(nome))) as CryptoKey | undefined) ?? null;
export const salvaChiave = async (nome: string, chiave: CryptoKey): Promise<void> => { await operazione("readwrite", (s) => s.put(chiave, nome)); };
/** Salva solo se non esiste già (due schede aperte insieme non si sovrascrivono la chiave a vicenda). */
const aggiungiChiave = async (nome: string, chiave: CryptoKey): Promise<void> => { await operazione("readwrite", (s) => s.add(chiave, nome)); };
export const cancellaChiave = async (nome: string): Promise<void> => { await operazione("readwrite", (s) => s.delete(nome)); };
/** Dimentica le chiavi delle famiglie su questo dispositivo (all'uscita, o su un computer condiviso). */
export async function cancellaChiaviFamiglia(): Promise<void> {
  if (!portachiaviDisponibile()) return;
  const nomi = (await operazione("readonly", (s) => s.getAllKeys())) as IDBValidKey[];
  for (const n of nomi) if (String(n).startsWith("famiglia:")) await cancellaChiave(String(n));
}

let locale: Promise<CryptoKey | null> | null = null;
/** La chiave di questo dispositivo (si crea al primo uso); null se il browser non permette di conservarla. */
export async function chiaveLocale(): Promise<CryptoKey | null> {
  if (!portachiaviDisponibile()) return null;
  locale ??= (async () => {
    try {
      const esistente = await leggiChiave("locale");
      if (esistente) return esistente;
      const k = await nuovaChiaveLocale();
      try { await aggiungiChiave("locale", k); return k; }
      catch { return (await leggiChiave("locale")) ?? null; } // un'altra scheda l'ha creata nel frattempo: si usa quella
    } catch { return null; }
  })();
  const k = await locale;
  if (!k) locale = null; // un errore passeggero non resta in memoria per tutta la sessione
  return k;
}
export const chiaveFamiglia = (id: string) => leggiChiave(`famiglia:${id}`).catch(() => null);
export const ricordaChiaveFamiglia = (id: string, k: CryptoKey) => salvaChiave(`famiglia:${id}`, k);
