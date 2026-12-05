/**
 * Cifratura nel browser (Web Crypto, AES-256-GCM). Serve a due cose:
 *  - cifrare sul dispositivo la chiave IA e i dati di salute, con una chiave che il browser non lascia esportare;
 *  - cifrare i dati della famiglia PRIMA di inviarli all'archivio online, con una chiave derivata da una passphrase che il server non conosce mai.
 * Formato: "enc1:" + IV (12 byte) + "." + testo cifrato, in base64 URL-safe. Il contesto (`aad`) lega il testo al suo posto:
 * un dato cifrato per una persona non si può far passare per quello di un'altra.
 */
const PREFISSO = "enc1:";
/** Iterazioni di PBKDF2 per la passphrase: rallentano chi prova a indovinarla (valore consigliato da OWASP per SHA-256). */
export const ITERAZIONI = 600_000;
export const MIN_PASSPHRASE = 12;

export class ErroreCifratura extends Error {}

const enc = new TextEncoder(), dec = new TextDecoder();
const subtle = () => globalThis.crypto?.subtle;
export const cifraturaDisponibile = (): boolean => typeof subtle()?.encrypt === "function";
export const èCifrato = (t: unknown): t is string => typeof t === "string" && t.startsWith(PREFISSO);

function aBase64(b: Uint8Array): string {
  let s = "";
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function daBase64(t: string): Uint8Array<ArrayBuffer> {
  const s = atob(t.replace(/-/g, "+").replace(/_/g, "/"));
  const u = new Uint8Array(new ArrayBuffer(s.length));
  for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
  return u;
}

/** Chiave casuale per questo dispositivo: non esportabile, resta nel browser. */
export function nuovaChiaveLocale(): Promise<CryptoKey> {
  return subtle()!.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

/** Chiave della famiglia, derivata dalla passphrase (e dall'id della famiglia come sale). Non esportabile. */
export async function derivaChiave(passphrase: string, sale: string, iterazioni = ITERAZIONI): Promise<CryptoKey> {
  const base = await subtle()!.importKey("raw", enc.encode(passphrase.normalize("NFKC")), "PBKDF2", false, ["deriveKey"]);
  return subtle()!.deriveKey({ name: "PBKDF2", salt: enc.encode(`mangiamo:${sale}`), iterations: iterazioni, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

export async function cifra(testo: string, chiave: CryptoKey, aad = ""): Promise<string> {
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const c = new Uint8Array(await subtle()!.encrypt({ name: "AES-GCM", iv, additionalData: enc.encode(aad) }, chiave, enc.encode(testo)));
  return `${PREFISSO}${aBase64(iv)}.${aBase64(c)}`;
}

export async function decifra(testo: string, chiave: CryptoKey, aad = ""): Promise<string> {
  if (!èCifrato(testo)) throw new ErroreCifratura("Testo non cifrato");
  try {
    const [iv, c] = testo.slice(PREFISSO.length).split(".");
    return dec.decode(await subtle()!.decrypt({ name: "AES-GCM", iv: daBase64(iv), additionalData: enc.encode(aad) }, chiave, daBase64(c)));
  } catch { throw new ErroreCifratura("Impossibile decifrare: chiave o contesto sbagliati, oppure dato alterato"); }
}

export const cifraJson = (v: unknown, chiave: CryptoKey, aad = "") => cifra(JSON.stringify(v), chiave, aad);
export const decifraJson = async <T = unknown>(t: string, chiave: CryptoKey, aad = ""): Promise<T> => JSON.parse(await decifra(t, chiave, aad)) as T;
