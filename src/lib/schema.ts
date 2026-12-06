import { z } from "zod";

export const ALIMENTAZIONI = [
  "mediterranea", "vegetariana", "vegana", "low-carb", "chetogenica", "sportiva", "iperproteica",
] as const;
export const PATOLOGIE = [
  "diabete", "ipertensione", "celiachia", "intolleranza-lattosio", "colesterolo-alto", "insufficienza-renale",
] as const;
export const OBIETTIVI = ["dimagrire", "mantenere", "aumentare"] as const;
export const ATTIVITA = ["sedentario", "leggera", "moderata", "intensa", "molto-intensa"] as const;
export const GIORNI_SETTIMANA = ["Lunedì", "Martedì", "Mercoledì", "Giovedì", "Venerdì", "Sabato", "Domenica"] as const;
import { TIPI_PASTO } from "./tipi";
export { TIPI_PASTO };

export const richiestaSchema = z.object({
  profilo: z.object({
    sesso: z.enum(["uomo", "donna"]),
    eta: z.number().int().min(14).max(100),
    pesoKg: z.number().min(30).max(300),
    altezzaCm: z.number().min(120).max(230),
    attivita: z.enum(ATTIVITA),
    obiettivo: z.enum(OBIETTIVI),
  }),
  alimentazione: z.enum(ALIMENTAZIONI),
  patologie: z.array(z.enum(PATOLOGIE)).default([]),
  esigenze: z.string().max(300).optional(), // es. "turni di notte", "gara di ciclismo"
  kcalManuali: z.number().int().min(1000).max(6000).optional(),
  ingredienti: z.array(z.string().trim().min(1).max(80)).max(80).default([]),
  // Alimenti o piatti che la persona non vuole mangiare: mai nel piano.
  // Piatti dei piani precedenti di questa persona (con gli ingredienti principali): non vanno riproposti.
  piattiRecenti: z.array(z.string().trim().min(1).max(120)).max(60).default([]),
  // Stili e ingredienti scelti a caso a ogni piano, per variare davvero.
  spunti: z.array(z.string().trim().min(1).max(120)).max(8).default([]),
  daEvitare: z.array(z.string().trim().min(1).max(60)).max(60).default([]),
  // Da dove prendere i pasti: dati dell'utente, database del web o IA (con quale precedenza).
  priorita: z.enum(["miei", "web", "ia"]).default("ia"),
  // Ricette dei database del web scelte dal SERVER per questa richiesta (il browser non le manda).
  ideeWeb: z.array(z.string().trim().min(1).max(200)).max(30).default([]),
  giorni: z.number().int().min(1).max(7).default(7), // da 1 a 7 giorni, a partire da lunedì
  pastiPerGiorno: z.array(z.enum(TIPI_PASTO)).min(1).max(5)
    .refine((a) => new Set(a).size === a.length, "Pasti ripetuti").default(["colazione", "pranzo", "cena"]),
  minutiPerPasto: z.number().int().min(5).max(240).default(30),
  budgetSettimanaleEuro: z.number().min(5).max(1000).optional(),
  // Percentuali delle calorie giornaliere per pasto, scelte dall'utente (se assenti valgono quelle di partenza).
  ripartoPasti: z.partialRecord(z.enum(TIPI_PASTO), z.number().int().min(1).max(90)).optional(),
  frequenze: z.array(z.object({
    alimento: z.string().trim().min(1).max(60),
    volteSettimana: z.number().int().min(0).max(21),
  })).max(30).default([]),
  // Se vero, le frequenze sono un obbligo e non solo un desiderio.
  frequenzeTassative: z.boolean().optional(),
  // Solo frutta e verdura di stagione: stagione e zona d'Italia guidano la scelta dell'IA e il controllo del piano.
  // Piani alimentari che l'utente già possiede (riassunti): l'IA li prende ad esempio.
  pianiEsempio: z.array(z.object({
    nome: z.string().trim().min(1).max(120), testo: z.string().trim().min(1).max(2500),
    piatti: z.array(z.object({ pasto: z.string().max(20), nome: z.string().min(1).max(100), ingredienti: z.array(z.string().max(40)).max(8) })).max(80).optional(),
  })).max(5).optional(),
  // Alimenti dell'archivio dell'utente (con le loro stagioni): base delle combinazioni dei pasti.
  archivioAlimenti: z.array(z.object({
    nome: z.string().trim().min(1).max(60),
    stagioni: z.array(z.enum(["primavera", "estate", "autunno", "inverno"])).max(4),
  })).max(300).optional(),
  soloStagione: z.boolean().optional(),
  stagione: z.enum(["primavera", "estate", "autunno", "inverno"]).optional(),
  zona: z.enum(["nord", "centro", "sud-isole"]).optional(),
}).superRefine((r, ctx) => {
  // La distribuzione delle calorie, se c'è, riguarda esattamente i pasti scelti.
  if (!r.ripartoPasti) return;
  const scelti = new Set<string>(r.pastiPerGiorno), dati = Object.keys(r.ripartoPasti);
  if (dati.length !== scelti.size || !dati.every((t) => scelti.has(t)))
    ctx.addIssue({ code: "custom", path: ["ripartoPasti"], message: "La distribuzione deve riguardare esattamente i pasti scelti" });
});
export type Richiesta = z.infer<typeof richiestaSchema>;

// Limiti generosi: proteggono i costi (il piano rientra nei prompt) senza rifiutare risposte normali dell'IA.
export const pastoSchema = z.object({
  tipo: z.string().max(40),
  nome: z.string().max(200),
  ingredienti: z.array(z.object({ nome: z.string().max(80), grammi: z.number(), categoria: z.string().max(40).optional() })).max(40),
  kcal: z.number(),
  proteine: z.number(),
  carboidrati: z.number(),
  grassi: z.number(),
  minuti: z.number(),
  costoEuro: z.number(),
  procedimento: z.string().max(2000).default(""), // note facoltative: i piani non contengono ricette
  manuale: z.boolean().optional(), // scritto o modificato dall'utente
});
export const pianoSchema = z.object({
  giorni: z.array(z.object({ nome: z.string().max(40), pasti: z.array(pastoSchema).max(10) })).min(1).max(7),
});
export type Piano = z.infer<typeof pianoSchema>;
