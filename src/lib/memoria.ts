import { cifra, decifra, èCifrato } from "./cifratura";
import { chiaveLocale } from "./portachiavi";

/** Esito di un salvataggio protetto. */
export type Salvataggio = "cifrato" | "chiaro" | "non-salvato";

/** Legge un valore dal browser, decifrandolo se serve. I valori vecchi, in chiaro, si leggono ancora (poi si risalvano cifrati). */
export async function leggiProtetto(nome: string): Promise<string | null> {
  let grezzo: string | null;
  try { grezzo = localStorage.getItem(nome); } catch { return null; }
  if (grezzo === null) return null;
  if (!èCifrato(grezzo)) return grezzo;
  const k = await chiaveLocale();
  if (!k) return null;
  try { return await decifra(grezzo, k, nome); } catch { return null; }
}

/**
 * Salva un valore nel browser, cifrato con la chiave del dispositivo. Se il browser non può cifrare:
 * con `soloCifrato` (la chiave IA) non salva niente; altrimenti salva in chiaro (così i dati non si perdono) e lo dice.
 */
export async function scriviProtetto(nome: string, valore: string | null, o: { soloCifrato?: boolean } = {}): Promise<Salvataggio> {
  try {
    if (valore === null) { localStorage.removeItem(nome); return "cifrato"; }
    const k = await chiaveLocale();
    if (k) { localStorage.setItem(nome, await cifra(valore, k, nome)); return "cifrato"; }
    // Senza la chiave non si riscrive mai in chiaro sopra un dato già cifrato (andrebbe perso o esposto).
    if (èCifrato(localStorage.getItem(nome))) return "non-salvato";
    if (o.soloCifrato) { localStorage.removeItem(nome); return "non-salvato"; }
    localStorage.setItem(nome, valore);
    return "chiaro";
  } catch { return "non-salvato"; }
}
