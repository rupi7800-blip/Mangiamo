import type { Piano } from "./schema";
import { TIPI_PASTO } from "./tipi";
import { aggiungiPasto, type Pasto } from "./pasto-utente";

// Niente zod qui: l'anteprima riusa questo file e deve restare leggera.
const GIORNI_SETTIMANA = ["Lunedì", "Martedì", "Mercoledì", "Giovedì", "Venerdì", "Sabato", "Domenica"] as const;
const testo = (v: unknown, max: number): v is string => typeof v === "string" && v.length <= max;
const numero = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** Legge un pasto salvato; null se non ha la forma attesa. */
function leggiPasto(x: any): Pasto | null {
  if (!x || typeof x !== "object") return null;
  if (!testo(x.tipo, 40) || !(TIPI_PASTO as readonly string[]).includes(x.tipo) || !testo(x.nome, 200) || !x.nome.trim()) return null;
  if (!Array.isArray(x.ingredienti) || x.ingredienti.length > 40) return null;
  const ingredienti = [];
  for (const i of x.ingredienti) {
    if (!i || !testo(i.nome, 80) || !numero(i.grammi)) return null;
    ingredienti.push({ nome: i.nome, grammi: i.grammi, ...(testo(i.categoria, 40) ? { categoria: i.categoria } : {}) });
  }
  if (![x.kcal, x.proteine, x.carboidrati, x.grassi, x.minuti, x.costoEuro].every(numero)) return null;
  const procedimento = testo(x.procedimento, 2000) ? x.procedimento : "";
  return { tipo: x.tipo, nome: x.nome, ingredienti, kcal: x.kcal, proteine: x.proteine, carboidrati: x.carboidrati, grassi: x.grassi, minuti: x.minuti, costoEuro: x.costoEuro, procedimento, manuale: true };
}

/** Un pasto creato dall'utente, da mangiare nei giorni scelti (0 = lunedì … 6 = domenica). */
export type PastoFisso = { id: string; giorni: number[]; pasto: Pasto };

export const MAX_PASTI_FISSI = 50;

/** Giorni scelti, senza doppioni, in ordine di settimana. */
export const giorniValidi = (v: unknown): number[] =>
  Array.isArray(v) ? [...new Set(v.filter((x): x is number => Number.isInteger(x) && x >= 0 && x <= 6))].sort((a, b) => a - b) : [];

/** Legge i pasti fissi salvati, scartando ciò che non ha la forma attesa. */
export function pulisciPastiFissi(v: unknown): PastoFisso[] {
  if (!Array.isArray(v)) return [];
  const fuori: PastoFisso[] = [];
  for (const x of v.slice(0, MAX_PASTI_FISSI)) {
    const pasto = leggiPasto(x?.pasto);
    if (!pasto || typeof x?.id !== "string") continue;
    const giorni = giorniValidi(x.giorni);
    if (giorni.length) fuori.push({ id: x.id.slice(0, 80), giorni, pasto });
  }
  return fuori;
}

/** I pasti fissi raggruppati per tipo, nell'ordine della giornata. */
export const perTipo = (fissi: PastoFisso[]) =>
  TIPI_PASTO.map((tipo) => ({ tipo, fissi: fissi.filter((f) => f.pasto.tipo === tipo) })).filter((g) => g.fissi.length);

export const nomiGiorni = (giorni: number[]) =>
  giorni.length === 7 ? "ogni giorno" : giorni.map((g) => GIORNI_SETTIMANA[g].slice(0, 3)).join(", ");

/**
 * Mette i pasti fissi nel piano, nei giorni scelti: al posto del pasto dello stesso tipo, se l'ha fatto l'app;
 * altrimenti lo aggiunge. Ripetere l'operazione non crea doppioni.
 */
export function applicaPastiFissi(piano: Piano, fissi: PastoFisso[]): Piano {
  let p = piano;
  for (const f of fissi) {
    for (const g of f.giorni) {
      const idx = p.giorni.findIndex((x) => x.nome === GIORNI_SETTIMANA[g]);
      if (idx < 0) continue;
      const pasti = p.giorni[idx].pasti;
      if (pasti.some((x) => x.manuale && x.tipo === f.pasto.tipo && x.nome === f.pasto.nome)) continue;
      const sost = pasti.findIndex((x) => x.tipo === f.pasto.tipo && !x.manuale);
      if (sost >= 0) p = { giorni: p.giorni.map((d, i) => (i !== idx ? d : { ...d, pasti: d.pasti.map((x, k) => (k === sost ? { ...f.pasto, manuale: true } : x)) })) };
      else p = aggiungiPasto(p, idx, { ...f.pasto, manuale: true });
    }
  }
  return p;
}
