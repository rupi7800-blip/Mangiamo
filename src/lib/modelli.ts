import type { Richiesta } from "./schema";

/**
 * Un modello per ogni compito, per spendere token dove servono:
 * - estrazione: leggere testo libero (alimenti, quantità); economico e veloce
 * - piano:      piani settimanali e sostituzione di un pasto
 * - revisione:  controllo finale dei soli casi complessi (costoso, usato di rado)
 */
export type Compito = "estrazione" | "piano" | "revisione";

const PREDEFINITI: Record<Compito, string> = {
  estrazione: "claude-haiku-5-5",
  piano: "claude-sonnet-5-5",
  revisione: "claude-opus-5-5",
};

/** Il modello si può cambiare con MANGIAMO_MODEL_ESTRAZIONE / _PIANO / _REVISIONE (MANGIAMO_MODEL vale per il piano). */
export function modello(compito: Compito, env: Record<string, string | undefined> = process.env): string {
  const specifico = env[`MANGIAMO_MODEL_${compito.toUpperCase()}`]?.trim();
  const vecchio = compito === "piano" ? env.MANGIAMO_MODEL?.trim() : undefined;
  return specifico || vecchio || PREDEFINITI[compito];
}

export const MAX_TOKEN = { estrazione: 1024, revisione: 800, pasto: 1200 } as const;

/**
 * Limite di token in uscita per un piano: cresce con giorni e pasti richiesti.
 * Un pasto in JSON (6-8 ingredienti con categoria, valori, procedimento) occupa fino a circa 350 token.
 * È un tetto, non un costo: si pagano solo i token davvero generati. Il massimo resta sotto la soglia
 * (circa 21.000) oltre cui l'SDK richiede lo streaming.
 */
export function maxTokenPiano(giorni: number, pastiPerGiorno: number): number {
  return Math.min(16000, 600 + 350 * giorni * pastiPerGiorno);
}

/** Casi in cui vale la pena far controllare il piano dal modello più accurato. */
export function casoComplesso(r: Pick<Richiesta, "patologie">): boolean {
  return r.patologie.length >= 2 || r.patologie.includes("insufficienza-renale");
}

export type Consumo = { input: number; output: number };
export const consumoZero = (): Consumo => ({ input: 0, output: 0 });
export const sommaConsumo = (a: Consumo | undefined, b: Consumo | undefined): Consumo => ({
  input: (a?.input ?? 0) + (b?.input ?? 0), output: (a?.output ?? 0) + (b?.output ?? 0),
});
