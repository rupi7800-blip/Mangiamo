import { z } from "zod";

export const ALIMENTAZIONI = [
  "mediterranea", "vegetariana", "vegana", "low-carb", "chetogenica", "sportiva", "iperproteica",
] as const;
export const PATOLOGIE = [
  "diabete", "ipertensione", "celiachia", "intolleranza-lattosio", "colesterolo-alto", "insufficienza-renale",
] as const;
export const OBIETTIVI = ["dimagrire", "mantenere", "aumentare"] as const;
export const ATTIVITA = ["sedentario", "leggera", "moderata", "intensa", "molto-intensa"] as const;
export const TIPI_PASTO = ["colazione", "spuntino", "pranzo", "merenda", "cena"] as const;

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
  ingredienti: z.array(z.string().min(1)).max(80).default([]),
  giorni: z.number().int().min(1).max(7).default(7),
  pastiPerGiorno: z.array(z.enum(TIPI_PASTO)).min(1).default(["colazione", "pranzo", "cena"]),
  minutiPerPasto: z.number().int().min(5).max(240).default(30),
  budgetSettimanaleEuro: z.number().min(5).max(1000).optional(),
  frequenze: z.array(z.object({
    alimento: z.string().min(1),
    volteSettimana: z.number().int().min(0).max(21),
  })).default([]),
});
export type Richiesta = z.infer<typeof richiestaSchema>;

export const pastoSchema = z.object({
  tipo: z.string(),
  nome: z.string(),
  ingredienti: z.array(z.object({ nome: z.string(), grammi: z.number(), categoria: z.string().optional() })),
  kcal: z.number(),
  proteine: z.number(),
  carboidrati: z.number(),
  grassi: z.number(),
  minuti: z.number(),
  costoEuro: z.number(),
  procedimento: z.string(),
});
export const pianoSchema = z.object({
  giorni: z.array(z.object({ nome: z.string(), pasti: z.array(pastoSchema) })).min(1),
});
export type Piano = z.infer<typeof pianoSchema>;
