import type { Piano } from "./schema";
import { richiestaSchema } from "./schema";
import { obiettivoDa } from "./calcolo";
import { ricalcolaEsito } from "./ricalcolo";
import { costruisciCorpo, type Esito, type Membro } from "./famiglia";

/** Come si preparano i pasti quando il piano è per più persone. */
export const MODI_PASTI = ["diversi", "uguali", "quantita"] as const;
export type ModoPasti = (typeof MODI_PASTI)[number];
export const èModoPasti = (x: unknown): x is ModoPasti => (MODI_PASTI as readonly string[]).includes(x as string);
export const NOMI_MODI: Record<ModoPasti, { nome: string; spiega: string }> = {
  diversi: { nome: "Pasti differenti", spiega: "Ognuno ha il proprio piano, pensato sul proprio profilo." },
  uguali: { nome: "Pasti uguali per tutti", spiega: "Stessi pasti e stesse quantità per tutta la famiglia." },
  quantita: { nome: "Stessi pasti, quantità diverse", spiega: "Stessi pasti per tutti; le quantità cambiano in base al fabbisogno di ciascuno." },
};

/** Modo scelto per la famiglia (vale per tutte le persone; se manca o non è valido, pasti differenti). */
export const modoPasti = (membri: Membro[]): ModoPasti => {
  const m = membri[0]?.dati.pastiFamiglia;
  return èModoPasti(m) ? m : "diversi";
};

const r1 = (n: number) => Math.round(n * 10) / 10;

/** Piano con tutte le quantità moltiplicate per un fattore (grammi, calorie, macro e costo). Non modifica l'originale. */
export function scalaPiano(piano: Piano, fattore: number): Piano {
  if (!Number.isFinite(fattore) || fattore <= 0 || fattore === 1) return structuredClone(piano);
  return {
    giorni: piano.giorni.map((g) => ({
      ...g,
      pasti: g.pasti.map((p) => ({
        ...p,
        ingredienti: p.ingredienti.map((i) => ({ ...i, grammi: Math.max(1, Math.round(i.grammi * fattore)) })),
        kcal: Math.round(p.kcal * fattore), proteine: r1(p.proteine * fattore), carboidrati: r1(p.carboidrati * fattore),
        grassi: r1(p.grassi * fattore), costoEuro: Math.round(p.costoEuro * fattore * 100) / 100,
      })),
    })),
  };
}

/**
 * Piano di un'altra persona a partire da quello di riferimento: stessi pasti, senza chiamare l'IA.
 * Con «quantita» le porzioni seguono il fabbisogno di ciascuno; con «uguali» restano identiche.
 */
export function derivaEsito(rif: Esito, m: Membro, modo: Exclude<ModoPasti, "diversi">): Esito | null {
  const corpo = costruisciCorpo(m.dati), r = richiestaSchema.safeParse(corpo), rr = richiestaSchema.safeParse(rif.richiesta);
  if (!r.success || !rr.success) return null;
  const mio = obiettivoDa(r.data).obiettivo, suo = obiettivoDa(rr.data).obiettivo;
  const piano = scalaPiano(rif.piano, modo === "quantita" ? mio.kcal / suo.kcal : 1);
  const base: Esito = { ...rif, obiettivo: mio, calorieAutomatiche: r.data.kcalManuali === undefined, richiesta: corpo, consumo: undefined };
  return ricalcolaEsito(base, piano);
}
