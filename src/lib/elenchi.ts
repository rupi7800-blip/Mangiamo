/** Aiuti comuni per le liste dell'utente: ricerca senza accenti e maiuscole, ordine alfabetico e «mostra altri». */
export const senzaAccenti = (t: string): string => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

/** Tiene le voci che contengono TUTTE le parole cercate (in qualunque ordine). Ricerca vuota = tutte. */
export function cercaIn<T>(voci: T[], ricerca: string, testo: (v: T) => string): T[] {
  const parole = senzaAccenti(ricerca).split(" ").filter(Boolean);
  if (!parole.length) return voci;
  return voci.filter((v) => { const t = senzaAccenti(testo(v)); return parole.every((p) => t.includes(p)); });
}

export const perNome = <T,>(nome: (v: T) => string) => (a: T, b: T) => nome(a).localeCompare(nome(b), "it", { sensitivity: "base" });

export const PASSO_ELENCO = 40;
/** Quante voci mostrare: le prime `mostrate`; `altre` dice quante restano. */
export const pagina = <T,>(voci: T[], mostrate: number): { voci: T[]; altre: number } => ({ voci: voci.slice(0, mostrate), altre: Math.max(0, voci.length - mostrate) });

/** «3 di 120» quando la ricerca restringe, «120» altrimenti. */
export const contatore = (mostrate: number, totale: number): string => (mostrate === totale ? String(totale) : `${mostrate} di ${totale}`);
