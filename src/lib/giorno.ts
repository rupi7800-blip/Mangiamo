import type { Piano } from "./schema";
import { giornoHa, giornoRispetta, type VincoliGiorno } from "./frequenze";
import { valutaPasto } from "./qualita";

type Giorno = Piano["giorni"][0];

/**
 * Controlla un giorno rifatto dall'IA: stessi pasti richiesti, vincoli sugli alimenti rispettati, piatti sensati,
 * calorie del giorno in linea. Restituisce l'elenco dei problemi (vuoto = va bene).
 */
export function verificaGiorno(g: Giorno, v: VincoliGiorno, tipi: readonly string[], kcalGiorno: number): string[] {
  const problemi: string[] = [];
  if (g.pasti.map((p) => p.tipo).sort().join() !== [...tipi].sort().join()) problemi.push(`i pasti devono essere esattamente: ${tipi.join(", ")}`);
  for (const a of v.includi) if (!giornoHa(g, a.trim().toLowerCase())) problemi.push(`manca «${a}», che deve esserci come ingrediente principale di un piatto`);
  for (const a of v.escludi) if (giornoHa(g, a.trim().toLowerCase())) problemi.push(`contiene «${a}», che non deve esserci`);
  if (problemi.length === 0 && !giornoRispetta(g, v)) problemi.push("gli alimenti obbligatori devono stare nel pranzo e nella cena (pasti principali), mai in colazione, spuntino o merenda");
  if (giornoRispetta(g, v) && problemi.length === 0) {
    for (const p of g.pasti) for (const x of valutaPasto(p, g.nome)) if (x.gravita !== "info") problemi.push(x.testo);
  }
  const kcal = g.pasti.reduce((a, p) => a + p.kcal, 0);
  if (kcalGiorno > 0 && Math.abs(kcal - kcalGiorno) / kcalGiorno > 0.25) problemi.push(`le calorie del giorno sono ${Math.round(kcal)}, devono essere circa ${Math.round(kcalGiorno)}`);
  return problemi;
}
