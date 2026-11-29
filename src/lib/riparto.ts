import { QUOTA_PASTO } from "./nutrition";

/**
 * Distribuzione delle calorie tra i pasti scelta dall'utente, in percentuale per tipo di pasto.
 * Nel modulo i valori sono testo; qui si controllano e si portano a numeri interi.
 */
export type RipartoTesto = Record<string, string>;
export type RipartoNumeri = Record<string, number>;

export const MIN_QUOTA = 1;
export const MAX_QUOTA = 90;

/** Percentuali di partenza per i pasti scelti: sommano esattamente a 100. */
export function ripartoPredefinito(tipi: string[]): RipartoNumeri {
  return normalizzaRiparto(Object.fromEntries(tipi.map((t) => [t, QUOTA_PASTO[t] ?? 0.2])));
}

/** Porta le quote a numeri interi che sommano esattamente a 100 (metodo del resto più grande). */
export function normalizzaRiparto(quote: Record<string, number>): RipartoNumeri {
  const chiavi = Object.keys(quote);
  const tot = chiavi.reduce((a, k) => a + Math.max(0, quote[k]), 0);
  if (!chiavi.length || tot <= 0) return {};
  const grezzi = chiavi.map((k) => (Math.max(0, quote[k]) * 100) / tot);
  const interi = grezzi.map(Math.floor);
  let resto = 100 - interi.reduce((a, b) => a + b, 0);
  [...grezzi.keys()].sort((a, b) => (grezzi[b] - interi[b]) - (grezzi[a] - interi[a])).forEach((i) => { if (resto-- > 0) interi[i]++; });
  return Object.fromEntries(chiavi.map((k, i) => [k, interi[i]]));
}

/** Legge i valori del modulo per i pasti scelti: undefined se manca qualcosa o non è valido (si usano le quote di partenza). */
export function ripartoValido(riparto: RipartoTesto | undefined, tipi: string[]): RipartoNumeri | undefined {
  if (!riparto || !tipi.length || !tipi.every((t) => riparto[t] !== undefined && riparto[t] !== "")) return undefined;
  const out: RipartoNumeri = {};
  for (const t of tipi) {
    const n = Math.round(Number(String(riparto[t]).replace(",", ".")));
    if (!Number.isFinite(n) || n < MIN_QUOTA || n > MAX_QUOTA) return undefined;
    out[t] = n;
  }
  return out;
}

export const sommaRiparto = (riparto: RipartoTesto | undefined, tipi: string[]): number =>
  tipi.reduce((a, t) => a + (Math.round(Number(String(riparto?.[t] ?? "").replace(",", ".")) || 0)), 0);

export const inTesto = (r: RipartoNumeri): RipartoTesto => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, String(v)]));
