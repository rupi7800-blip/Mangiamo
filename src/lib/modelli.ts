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

/** Modelli che l'utente può scegliere dall'app. Solo questi sono accettati dal server (niente nomi arbitrari). */
export const MODELLI_DISPONIBILI = [
  { id: "claude-haiku-5-5", nome: "Haiku 5.5", nota: "il più veloce ed economico" },
  { id: "claude-sonnet-5-5", nome: "Sonnet 5.5", nota: "equilibrato" },
  { id: "claude-opus-5-5", nome: "Opus 5.5", nota: "il più accurato, il più costoso" },
] as const;
const ID_AMMESSI = new Set<string>(MODELLI_DISPONIBILI.map((m) => m.id));
export const nomeModello = (id: string) => MODELLI_DISPONIBILI.find((m) => m.id === id)?.nome ?? id;

/** Scelte dell'utente: un modello per compito; per la revisione anche "off" (nessuna revisione). */
export type Scelte = { estrazione?: string; piano?: string; revisione?: string; /** Vero: i piani li compone solo il software interno, senza IA e senza chiave. */ interno?: boolean };

/** Legge le scelte dall'intestazione della richiesta, scartando tutto ciò che non è ammesso. */
export function scelteDaIntestazione(testo: string | null | undefined): Scelte {
  try {
    const o = JSON.parse(testo ?? "{}") as Record<string, unknown>;
    const out: Scelte = {};
    for (const c of ["estrazione", "piano"] as const) if (typeof o[c] === "string" && ID_AMMESSI.has(o[c] as string)) out[c] = o[c] as string;
    if (o.revisione === "off" || (typeof o.revisione === "string" && ID_AMMESSI.has(o.revisione))) out.revisione = o.revisione as string;
    return out;
  } catch { return {}; }
}

/** Ordine: scelta dell'utente, poi variabili d'ambiente (MANGIAMO_MODEL_ESTRAZIONE / _PIANO / _REVISIONE), poi predefinito. */
export function modello(compito: Compito, env: Record<string, string | undefined> = process.env, scelte: Scelte = {}): string {
  const scelto = scelte[compito];
  if (scelto && ID_AMMESSI.has(scelto)) return scelto;
  const specifico = env[`MANGIAMO_MODEL_${compito.toUpperCase()}`]?.trim();
  const vecchio = compito === "piano" ? env.MANGIAMO_MODEL?.trim() : undefined;
  return specifico || vecchio || PREDEFINITI[compito];
}

export const MAX_TOKEN = { estrazione: 1024, revisione: 800, pasto: 1200, giorno: 3000 } as const;

/**
 * Limite di token in uscita per un piano: cresce con giorni e pasti richiesti.
 * Un pasto in JSON (fino a 8 ingredienti con categoria, valori nutrizionali) occupa fino a circa 350 token.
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

/** Consumo di un compito, con il modello usato: serve al pannello dei consumi. */
export type UsoCompito = Consumo & { modello: string };
export type Consumi = Partial<Record<Compito, UsoCompito>>;
