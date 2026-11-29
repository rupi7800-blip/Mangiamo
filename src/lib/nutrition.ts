import type { Richiesta } from "./schema";

export type Profilo = Richiesta["profilo"];
export type Macro = { kcal: number; proteineG: number; carboidratiG: number; grassiG: number };

const FATTORI_ATTIVITA: Record<Profilo["attivita"], number> = {
  sedentario: 1.2, leggera: 1.375, moderata: 1.55, intensa: 1.725, "molto-intensa": 1.9,
};
const FATTORE_OBIETTIVO: Record<Profilo["obiettivo"], number> = {
  dimagrire: 0.85, mantenere: 1, aumentare: 1.1,
};

/** Metabolismo basale, formula di Mifflin-St Jeor. */
export function metabolismoBasale(p: Profilo): number {
  const base = 10 * p.pesoKg + 6.25 * p.altezzaCm - 5 * p.eta;
  return Math.round(base + (p.sesso === "uomo" ? 5 : -161));
}

/** Fabbisogno giornaliero in base ad attività e obiettivo. */
export function fabbisognoKcal(p: Profilo): number {
  return Math.round(metabolismoBasale(p) * FATTORI_ATTIVITA[p.attivita] * FATTORE_OBIETTIVO[p.obiettivo]);
}

/** Ripartizione in percentuale delle calorie: [proteine, carboidrati, grassi]. */
export const RIPARTIZIONI: Record<string, [number, number, number]> = {
  mediterranea: [0.18, 0.5, 0.32],
  vegetariana: [0.17, 0.53, 0.3],
  vegana: [0.16, 0.54, 0.3],
  "low-carb": [0.25, 0.25, 0.5],
  chetogenica: [0.2, 0.05, 0.75],
  sportiva: [0.22, 0.53, 0.25],
  iperproteica: [0.3, 0.4, 0.3],
};

export function calcolaMacro(kcal: number, ripartizione: [number, number, number]): Macro {
  const [p, c, g] = ripartizione;
  return {
    kcal,
    proteineG: Math.round((kcal * p) / 4),
    carboidratiG: Math.round((kcal * c) / 4),
    grassiG: Math.round((kcal * g) / 9),
  };
}

/** Quota indicativa delle calorie giornaliere per tipo di pasto (poi normalizzata su quelli scelti). */
export const QUOTA_PASTO: Record<string, number> = { colazione: 0.22, spuntino: 0.08, pranzo: 0.3, merenda: 0.08, cena: 0.32 };

/**
 * Calorie per ogni pasto scelto, che sommano al totale giornaliero. Con `riparto` (percentuali scelte dall'utente,
 * una per ogni pasto) si usa quella distribuzione, altrimenti le quote di partenza.
 */
export function kcalPerPasto(kcalGiorno: number, tipi: string[], riparto?: Record<string, number>): Record<string, number> {
  const personale = !!riparto && tipi.length > 0 && tipi.every((t) => (riparto[t] ?? 0) > 0);
  const quote = tipi.map((t) => (personale ? (riparto as Record<string, number>)[t] : QUOTA_PASTO[t] ?? 0.2));
  const tot = quote.reduce((a, b) => a + b, 0) || 1;
  return Object.fromEntries(tipi.map((t, i) => [t, Math.round((kcalGiorno * quote[i]) / tot)]));
}
