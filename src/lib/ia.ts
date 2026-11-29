import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { giorniAttesi, giorniDistribuiti } from "./frequenze";
export { giorniAttesi };
import { GIORNI_SETTIMANA, pastoSchema, pianoSchema, type Piano, type Richiesta } from "./schema";
import { MAX_TOKEN, maxTokenPiano, modello, type Compito, type Consumo, type Scelte } from "./modelli";
import { kcalPerPasto, type Macro } from "./nutrition";
import { REGOLE_ALIMENTAZIONE, REGOLE_PATOLOGIE } from "./profili";
import type { Avviso } from "./bilancio";

export class ChiaveMancante extends Error {}
export class ChiaveNonValida extends Error {}
/** Risposta inutilizzabile, ma i token sono stati spesi: si conservano per mostrarli. */
export class ErroreRisposta extends Error {
  constructor(messaggio: string, public uso: Consumo = { input: 0, output: 0 }) { super(messaggio); }
}
export class RispostaTroncata extends ErroreRisposta {}
export class RispostaNonValida extends ErroreRisposta {}

/** La chiave dell'utente (intestazione) prevale su quella del server. Non viene mai registrata nei log. */
export function risolviChiave(daUtente: string | null | undefined, daServer = process.env.ANTHROPIC_API_KEY): string {
  const k = (daUtente ?? "").trim() || (daServer ?? "").trim();
  if (!k) throw new ChiaveMancante("Chiave IA mancante");
  if (k.length > 300 || /\s/.test(k)) throw new ChiaveNonValida("Formato della chiave non valido");
  return k;
}

const ISTRUZIONI = `Sei un assistente per la pianificazione dei pasti, cucina italiana, rispondi in italiano.
Non sostituisci medico o dietista. Rispondi SOLO con JSON valido e compatto (una sola riga, senza indentazione né spazi inutili), senza testo attorno, in questa forma:
{"giorni":[{"nome":"Lunedì","pasti":[{"tipo":"pranzo","nome":"...","ingredienti":[{"nome":"branzino","grammi":100,"categoria":"pesce"}],
"kcal":0,"proteine":0,"carboidrati":0,"grassi":0,"minuti":0,"costoEuro":0,"procedimento":"..."}]}]}
"categoria" è il gruppo alimentare generico in minuscolo (pesce, carne, legumi, uova, latticini, cereali, verdura, frutta, frutta secca, olio...). Proteine, carboidrati e grassi sono in grammi per pasto. I numeri devono tornare: kcal = 4*proteine + 4*carboidrati + 9*grassi.`;

export function costruisciRichiesta(r: Richiesta, obiettivo: Macro, avvisiPrecedenti: Avviso[] = []): string {
  const righe = [
    `Alimentazione: ${r.alimentazione}. ${REGOLE_ALIMENTAZIONE[r.alimentazione]}`,
    ...r.patologie.map((p) => REGOLE_PATOLOGIE[p].regola),
    r.esigenze ? `Esigenze particolari: ${r.esigenze}` : "",
    `Persona: ${r.profilo.sesso}, ${r.profilo.eta} anni, ${r.profilo.pesoKg} kg, ${r.profilo.altezzaCm} cm, attività ${r.profilo.attivita}, obiettivo ${r.profilo.obiettivo}.`,
    `Obiettivo giornaliero: ${obiettivo.kcal} kcal, proteine ${obiettivo.proteineG} g, carboidrati ${obiettivo.carboidratiG} g, grassi ${obiettivo.grassiG} g.`,
    `Piano di esattamente ${r.giorni} ${r.giorni === 1 ? "giorno" : "giorni"} (${GIORNI_SETTIMANA.slice(0, r.giorni).join(", ")}), con questi nomi e in questo ordine${r.giorni === 7 ? ": è un piano settimanale completo" : ""}. Ogni giorno deve avere tutti questi pasti, né più né meno, in quest'ordine: ${r.pastiPerGiorno.join(", ")}.`,
    `${r.ripartoPasti ? "Calorie per pasto scelte dall'utente (rispettale, con uno scarto massimo del 10%)" : "Calorie indicative per pasto"}: ${Object.entries(kcalPerPasto(obiettivo.kcal, r.pastiPerGiorno, r.ripartoPasti)).map(([t, k]) => `${t} circa ${k} kcal`).join(", ")}. Spuntino e merenda sono piccoli: frutta, yogurt, frutta secca, pane e simili.`,
    `Tempo massimo per pasto: ${r.minutiPerPasto} minuti.`,
    r.budgetSettimanaleEuro ? `Budget settimanale: ${r.budgetSettimanaleEuro} €.` : "",
    r.ingredienti.length ? `Ingredienti disponibili (usali in via prioritaria, puoi aggiungerne altri): ${r.ingredienti.join(", ")}.` : "",
    ...r.frequenze.map((f) => {
      if (!r.frequenzeTassative) return `"${f.alimento}" deve comparire in ${f.volteSettimana} giorni a settimana.`;
      const n = giorniAttesi(f.volteSettimana, r.giorni);
      return n === 0
        ? `OBBLIGATORIO: "${f.alimento}" NON deve comparire mai nel piano (condizione non negoziabile).`
        : `OBBLIGATORIO: "${f.alimento}" deve comparire in esattamente ${n} ${n === 1 ? "giorno" : "giorni"} su ${r.giorni} del piano, né di più né di meno: ` +
          `${giorniDistribuiti(n, r.giorni).map((i) => GIORNI_SETTIMANA[i]).join(", ")} (in almeno un pasto del giorno) e in nessun altro giorno (condizione non negoziabile).`;
    }),
    avvisiPrecedenti.length
      ? `Il piano precedente aveva questi problemi, correggili:\n- ${avvisiPrecedenti.map((a) => a.testo).join("\n- ")}`
      : "",
  ];
  return righe.filter(Boolean).join("\n");
}

export function estraiPiano(testo: string): Piano {
  const inizio = testo.indexOf("{"), fine = testo.lastIndexOf("}");
  if (inizio < 0 || fine < 0) throw new Error("Risposta dell'IA senza JSON");
  return pianoSchema.parse(JSON.parse(testo.slice(inizio, fine + 1)));
}

type Pasto = Piano["giorni"][0]["pasti"][0];

/** Una sola chiamata all'IA: sceglie il modello in base al compito e riporta i token consumati. */
export async function chiedi(o: {
  compito: Compito; sistema: string; utente: string; maxTokens: number; apiKey: string; scelte?: Scelte;
}): Promise<{ testo: string; uso: Consumo }> {
  const client = new Anthropic({ apiKey: o.apiKey });
  const risposta = await client.messages.create({
    model: modello(o.compito, process.env, o.scelte),
    max_tokens: o.maxTokens,
    system: o.sistema,
    messages: [{ role: "user", content: o.utente }],
  });
  const uso = { input: risposta.usage?.input_tokens ?? 0, output: risposta.usage?.output_tokens ?? 0 };
  if (risposta.stop_reason === "max_tokens") throw new RispostaTroncata("Risposta dell'IA troncata", uso);
  return { testo: risposta.content.map((b) => (b.type === "text" ? b.text : "")).join(""), uso };
}

function estraiOggetto(testo: string): unknown {
  const inizio = testo.indexOf("{"), fine = testo.lastIndexOf("}");
  if (inizio < 0 || fine < 0) throw new Error("Risposta dell'IA senza JSON");
  return JSON.parse(testo.slice(inizio, fine + 1));
}

export async function generaPiano(
  r: Richiesta, obiettivo: Macro, avvisiPrecedenti: Avviso[] = [], apiKey = "", scelte: Scelte = {},
): Promise<{ piano: Piano; uso: Consumo }> {
  const { testo, uso } = await chiedi({
    compito: "piano", sistema: ISTRUZIONI, apiKey: risolviChiave(apiKey), scelte,
    utente: costruisciRichiesta(r, obiettivo, avvisiPrecedenti),
    maxTokens: maxTokenPiano(r.giorni, r.pastiPerGiorno.length),
  });
  try { return { piano: estraiPiano(testo), uso }; }
  catch { throw new RispostaNonValida("Piano dell'IA non valido", uso); }
}

export function estraiPasto(testo: string): Pasto {
  return pastoSchema.parse(estraiOggetto(testo));
}

/** Chiede un solo pasto alternativo, con calorie e macro simili. */
export async function sostituisciPasto(
  r: Richiesta, obiettivo: Macro, vecchio: Pasto, giorno: string, apiKey = "", scelte: Scelte = {}, vincoli = "",
): Promise<{ pasto: Pasto; uso: Consumo }> {
  const utente = costruisciRichiesta(r, obiettivo) +
    `\n\nSostituisci SOLO il pasto "${vecchio.nome}" (${vecchio.tipo}, ${giorno}): ${vecchio.kcal} kcal, ` +
    `P ${vecchio.proteine} g, C ${vecchio.carboidrati} g, G ${vecchio.grassi} g. ` +
    `Proponi un piatto diverso, con valori simili e gli stessi vincoli. ` +
    (vincoli ? `${vincoli} ` : "") +
    `Rispondi con UN SOLO oggetto JSON di pasto (non il piano intero), con "tipo": "${vecchio.tipo}".`;
  const { testo, uso } = await chiedi({ compito: "piano", sistema: ISTRUZIONI, utente, maxTokens: MAX_TOKEN.pasto, apiKey: risolviChiave(apiKey), scelte });
  try { return { pasto: estraiPasto(testo), uso }; }
  catch { throw new RispostaNonValida("Pasto dell'IA non valido", uso); }
}

// ---------- Estrazione: testo libero -> alimenti (modello economico) ----------

export const alimentiSchema = z.object({
  alimenti: z.array(z.object({
    nome: z.string().min(1).max(60),
    quantita: z.number().nonnegative().nullable().optional(),
    unita: z.string().max(10).nullable().optional(),
  })).max(40),
});
export type Alimento = z.infer<typeof alimentiSchema>["alimenti"][number];

const ISTRUZIONI_ESTRAZIONE = `Estrai gli alimenti da un testo in italiano. Rispondi SOLO con JSON valido:
{"alimenti":[{"nome":"uova","quantita":2,"unita":"pz"}]}
Converti i numeri scritti a parole ("due" -> 2). "unita" è una tra g, kg, ml, l, pz oppure null se non indicata; "quantita" è null se non indicata.
"nome" è l'alimento al singolare o plurale naturale, senza quantità né articoli ("yogurt greco"). Ignora ciò che non è un alimento.`;

export const MAX_TESTO_ESTRAZIONE = 500;

export async function estraiAlimenti(testo: string, apiKey = "", scelte: Scelte = {}): Promise<{ alimenti: Alimento[]; uso: Consumo }> {
  const { testo: risposta, uso } = await chiedi({
    compito: "estrazione", sistema: ISTRUZIONI_ESTRAZIONE, maxTokens: MAX_TOKEN.estrazione,
    utente: testo.slice(0, MAX_TESTO_ESTRAZIONE), apiKey: risolviChiave(apiKey), scelte,
  });
  try { return { alimenti: alimentiSchema.parse(estraiOggetto(risposta)).alimenti, uso }; }
  catch { throw new RispostaNonValida("Elenco alimenti non valido", uso); }
}

/** Testo breve per ogni alimento ("uova 2 pz", "latte 1.5 l"). Decimali con il punto: la virgola separa le voci nel campo. */
export function descriviAlimenti(alimenti: Alimento[]): string[] {
  return alimenti.map((a) => [a.nome.trim(), a.quantita != null ? String(a.quantita) : "", a.quantita != null ? a.unita ?? "" : ""]
    .filter(Boolean).join(" ")).filter(Boolean);
}

// ---------- Revisione: solo casi complessi (modello più accurato) ----------

const ISTRUZIONI_REVISIONE = `Sei un revisore di piani alimentari. Controlla SOLO se il piano viola le regole indicate
(alimenti vietati o sconsigliati, sale, glutine, lattosio, proteine, ecc.). Non commentare gusto o varietà.
Rispondi SOLO con JSON valido: {"problemi":["..."]} con al massimo 5 frasi brevi in italiano; lista vuota se è tutto in regola.`;

const revisioneSchema = z.object({
  problemi: z.array(z.string()).transform((a) => a.slice(0, 5).map((t) => t.slice(0, 300))),
});

/** Versione compatta del piano per la revisione: nomi e ingredienti, senza procedimenti (meno token in ingresso). */
export function riassuntoPiano(piano: Piano): string {
  return piano.giorni.map((g) => `${g.nome}: ` + g.pasti.map((p) =>
    `${p.tipo} ${p.nome} (${p.ingredienti.map((i) => `${i.nome} ${i.grammi}g`).join(", ")}; ${p.kcal} kcal)`).join(" | ")).join("\n");
}

export async function revisionePiano(r: Richiesta, piano: Piano, apiKey = "", scelte: Scelte = {}): Promise<{ problemi: string[]; uso: Consumo }> {
  const regole = [`Alimentazione: ${r.alimentazione}. ${REGOLE_ALIMENTAZIONE[r.alimentazione]}`, ...r.patologie.map((p) => REGOLE_PATOLOGIE[p].regola)].join("\n");
  const { testo, uso } = await chiedi({
    compito: "revisione", sistema: ISTRUZIONI_REVISIONE, maxTokens: MAX_TOKEN.revisione, apiKey: risolviChiave(apiKey), scelte,
    utente: `Regole:\n${regole}\n\nPiano:\n${riassuntoPiano(piano)}`,
  });
  try { return { problemi: revisioneSchema.parse(estraiOggetto(testo)).problemi, uso }; }
  catch { throw new RispostaNonValida("Revisione non valida", uso); }
}
