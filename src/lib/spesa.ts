import type { Piano } from "./schema";

export type VoceSpesa = { nome: string; grammi: number; giaDisponibile: boolean };

/** Somma gli ingredienti di tutto il piano. Funzione pura. */
export function listaSpesa(piano: Piano, disponibili: string[] = []): VoceSpesa[] {
  const posseduti = disponibili.map((d) => d.trim().toLowerCase()).filter(Boolean);
  const totali = new Map<string, number>();
  for (const g of piano.giorni)
    for (const p of g.pasti)
      for (const i of p.ingredienti) {
        const k = i.nome.trim().toLowerCase();
        totali.set(k, (totali.get(k) ?? 0) + i.grammi);
      }
  return [...totali]
    .map(([nome, grammi]) => ({
      nome, grammi: Math.round(grammi),
      giaDisponibile: posseduti.some((d) => nome.includes(d) || d.includes(nome)),
    }))
    .sort((a, b) => Number(a.giaDisponibile) - Number(b.giaDisponibile) || a.nome.localeCompare(b.nome, "it"));
}

/** Sostituisce un pasto senza modificare il piano originale. */
export function sostituisciPastoNelPiano(piano: Piano, giorno: number, pasto: number, nuovo: Piano["giorni"][0]["pasti"][0]): Piano {
  if (!piano.giorni[giorno]?.pasti[pasto]) throw new RangeError("Pasto inesistente");
  return {
    giorni: piano.giorni.map((g, gi) =>
      gi !== giorno ? g : { ...g, pasti: g.pasti.map((p, pi) => (pi === pasto ? nuovo : p)) }),
  };
}

// ---------- Costo della spesa ----------

const centesimi = (n: number) => Math.round(n * 100) / 100;

/** "68,40 €": due decimali, virgola. */
export const formattaEuro = (n: number): string => `${centesimi(n).toFixed(2).replace(".", ",")} €`;

export type RiepilogoCosto = {
  /** Costo stimato di tutto il piano (somma dei pasti). */
  totale: number;
  giorni: number;
  /** Equivalente su 7 giorni (uguale al totale se il piano è già di 7 giorni). */
  settimanale: number;
  budget?: number;
  /** Budget meno costo settimanale: negativo se il budget è superato. */
  differenza?: number;
};

/** Somma i costi stimati dei pasti e li confronta con il budget settimanale, se c'è. */
export function riepilogoCosto(piano: Piano, budgetSettimanale?: number): RiepilogoCosto {
  const totale = centesimi(piano.giorni.reduce((a, g) => a + g.pasti.reduce((s, p) => s + (Number.isFinite(p.costoEuro) ? p.costoEuro : 0), 0), 0));
  const giorni = piano.giorni.length;
  const settimanale = giorni > 0 ? centesimi((totale / giorni) * 7) : 0;
  const budget = budgetSettimanale && budgetSettimanale > 0 ? budgetSettimanale : undefined;
  return { totale, giorni, settimanale, ...(budget !== undefined ? { budget, differenza: centesimi(budget - settimanale) } : {}) };
}

/** Somma di più persone: totale e settimanale si sommano; il budget solo se ce l'hanno tutte. */
export function sommaCosti(righe: RiepilogoCosto[]): { totale: number; settimanale: number; budget?: number; differenza?: number } {
  const settimanale = centesimi(righe.reduce((a, r) => a + r.settimanale, 0));
  const totale = centesimi(righe.reduce((a, r) => a + r.totale, 0));
  const tutti = righe.length > 0 && righe.every((r) => r.budget !== undefined);
  const budget = tutti ? centesimi(righe.reduce((a, r) => a + (r.budget as number), 0)) : undefined;
  return { totale, settimanale, ...(budget !== undefined ? { budget, differenza: centesimi(budget - settimanale) } : {}) };
}

/** "Costo stimato della spesa: 63,00 € a settimana. Budget settimanale 70,00 €: restano 7,00 €." */
export function descriviCosto(r: RiepilogoCosto): string {
  const base = `Costo stimato della spesa: ${formattaEuro(r.totale)}${r.giorni !== 7 ? ` per ${r.giorni} ${r.giorni === 1 ? "giorno" : "giorni"} (circa ${formattaEuro(r.settimanale)} a settimana)` : " a settimana"}`;
  if (r.budget === undefined || r.differenza === undefined) return base;
  return `${base}. Budget settimanale ${formattaEuro(r.budget)}: ${r.differenza >= 0 ? `restano ${formattaEuro(r.differenza)}` : `superato di ${formattaEuro(-r.differenza)}`}.`;
}
