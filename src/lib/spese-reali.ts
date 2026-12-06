import type { Piano } from "./schema";

/** Prezzi veri letti da scontrini e liste di spese dell'utente, ridotti a «euro al chilo» (o al litro). */
export type PrezzoReale = { id: string; nome: string; prezzoKg: number };
export const MAX_PREZZI = 300;

/** Una riga letta da un file: cosa è stato comprato, quanto, e quanto è stato pagato in tutto. */
export type RigaSpesa = { nome: string; quantita?: number | null; unita?: string | null; importo?: number | null };

const FATTORE_KG: Record<string, number> = { g: 0.001, kg: 1, ml: 0.001, l: 1 }; // un litro vale circa un chilo

const normalizza = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
const idDi = (nome: string) => normalizza(nome).replace(/ /g, "-").slice(0, 60);

/** Trasforma una riga in prezzo al chilo. null se mancano quantità, unità o importo, o se l'unità è a pezzi (peso ignoto). */
export function prezzoDaRiga(r: RigaSpesa): PrezzoReale | null {
  const nome = r.nome.trim().replace(/\s+/g, " ").slice(0, 60);
  const f = FATTORE_KG[String(r.unita ?? "").toLowerCase()];
  if (!nome || !f || !r.quantita || r.quantita <= 0 || !r.importo || r.importo <= 0 || r.importo > 10000) return null;
  const prezzoKg = Math.round((r.importo / (r.quantita * f)) * 100) / 100;
  if (!Number.isFinite(prezzoKg) || prezzoKg <= 0 || prezzoKg > 5000) return null;
  return { id: idDi(nome), nome, prezzoKg };
}

/** Aggiunge o aggiorna prezzi: lo stesso prodotto sostituisce quello vecchio. null se si supera il massimo. */
export function aggiungiPrezzi(lista: PrezzoReale[], nuovi: PrezzoReale[]): PrezzoReale[] | null {
  const m = new Map(lista.map((p) => [p.id, p]));
  for (const p of nuovi) m.set(p.id, p);
  return m.size > MAX_PREZZI ? null : [...m.values()];
}

/** Unisce i prezzi di più persone (sono fatti di mercato, non personali): l'ultimo vince. */
export function unisciPrezzi(liste: PrezzoReale[][]): PrezzoReale[] {
  const m = new Map<string, PrezzoReale>();
  for (const l of liste) for (const p of l) m.set(p.id, p);
  return [...m.values()];
}

/** Pulisce dati salvati o arrivati dalla rete. */
export function pulisciPrezzi(v: unknown): PrezzoReale[] {
  if (!Array.isArray(v)) return [];
  const m = new Map<string, PrezzoReale>();
  for (const x of v) {
    if (!x || typeof x !== "object") continue;
    const o = x as Record<string, unknown>;
    if (typeof o.nome !== "string" || !o.nome.trim() || typeof o.prezzoKg !== "number" || !(o.prezzoKg > 0) || o.prezzoKg > 5000) continue;
    const nome = o.nome.trim().slice(0, 60), id = idDi(nome);
    if (id) m.set(id, { id, nome, prezzoKg: Math.round(o.prezzoKg * 100) / 100 });
    if (m.size >= MAX_PREZZI) break;
  }
  return [...m.values()];
}

/** Prezzo più adatto a un ingrediente: nome uguale o contenuto uno nell'altro; a parità vince il nome più simile. */
export function trovaPrezzo(ingrediente: string, prezzi: PrezzoReale[]): PrezzoReale | null {
  const n = normalizza(ingrediente);
  if (n.length < 3) return null;
  let migliore: PrezzoReale | null = null, distanza = Infinity;
  for (const p of prezzi) {
    const s = normalizza(p.nome);
    if (s.length < 3 || !(n === s || n.includes(s) || s.includes(n))) continue;
    const d = Math.abs(n.length - s.length);
    if (d < distanza) { migliore = p; distanza = d; }
  }
  return migliore;
}

export type CostoReale = {
  totale: number; giorni: number; settimanale: number;
  /** Quota (0-1) del peso degli ingredienti che ha un prezzo vero. */
  copertura: number;
  /** Ingredienti con prezzo vero e ingredienti senza (i più pesanti per primi). */
  conPrezzo: number; senzaPrezzo: string[];
};

const centesimi = (n: number) => Math.round(n * 100) / 100;

/**
 * Costo del piano con i prezzi veri dell'utente. Per ogni pasto gli ingredienti con un prezzo si pagano a prezzo vero;
 * per la parte rimanente (peso senza prezzo) si usa la stima dell'IA, in proporzione al peso. null se nessun ingrediente ha un prezzo.
 */
export function costoReale(piano: Piano, prezzi: PrezzoReale[]): CostoReale | null {
  if (!prezzi.length) return null;
  let totale = 0, grTot = 0, grTrovati = 0, trovati = new Set<string>();
  const mancanti = new Map<string, number>();
  for (const g of piano.giorni) for (const p of g.pasti) {
    const gp = p.ingredienti.reduce((s, i) => s + i.grammi, 0);
    let reale = 0, grPasto = 0;
    for (const i of p.ingredienti) {
      const pr = trovaPrezzo(i.nome, prezzi);
      grTot += i.grammi;
      if (pr) { reale += (i.grammi / 1000) * pr.prezzoKg; grPasto += i.grammi; trovati.add(i.nome.trim().toLowerCase()); }
      else mancanti.set(i.nome.trim().toLowerCase(), (mancanti.get(i.nome.trim().toLowerCase()) ?? 0) + i.grammi);
    }
    grTrovati += grPasto;
    const stima = Number.isFinite(p.costoEuro) ? p.costoEuro : 0;
    totale += reale + (gp > 0 ? stima * (1 - grPasto / gp) : stima);
  }
  if (!grTrovati) return null;
  const giorni = piano.giorni.length;
  return {
    totale: centesimi(totale), giorni, settimanale: giorni ? centesimi((totale / giorni) * 7) : 0,
    copertura: grTot ? grTrovati / grTot : 0, conPrezzo: trovati.size,
    senzaPrezzo: [...mancanti].sort((a, b) => b[1] - a[1]).map(([n]) => n).slice(0, 8),
  };
}

/** Somma di più piani. La copertura è la media pesata semplice; gli ingredienti senza prezzo sono uniti. */
export function sommaCostiReali(righe: CostoReale[]): CostoReale | null {
  if (!righe.length) return null;
  return {
    totale: centesimi(righe.reduce((a, r) => a + r.totale, 0)), giorni: righe[0].giorni,
    settimanale: centesimi(righe.reduce((a, r) => a + r.settimanale, 0)),
    copertura: righe.reduce((a, r) => a + r.copertura, 0) / righe.length,
    conPrezzo: righe.reduce((a, r) => a + r.conPrezzo, 0),
    senzaPrezzo: [...new Set(righe.flatMap((r) => r.senzaPrezzo))].slice(0, 8),
  };
}
