import Anthropic from "@anthropic-ai/sdk";
import { pastoSchema, pianoSchema, type Piano, type Richiesta } from "./schema";
import type { Macro } from "./nutrition";
import { REGOLE_ALIMENTAZIONE, REGOLE_PATOLOGIE } from "./profili";
import type { Avviso } from "./bilancio";

export class ChiaveMancante extends Error {}
export class ChiaveNonValida extends Error {}

/** La chiave dell'utente (intestazione) prevale su quella del server. Non viene mai registrata nei log. */
export function risolviChiave(daUtente: string | null | undefined, daServer = process.env.ANTHROPIC_API_KEY): string {
  const k = (daUtente ?? "").trim() || (daServer ?? "").trim();
  if (!k) throw new ChiaveMancante("Chiave IA mancante");
  if (k.length > 300 || /\s/.test(k)) throw new ChiaveNonValida("Formato della chiave non valido");
  return k;
}

const ISTRUZIONI = `Sei un assistente per la pianificazione dei pasti, cucina italiana, rispondi in italiano.
Non sostituisci medico o dietista. Rispondi SOLO con JSON valido, senza testo attorno, in questa forma:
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
    `Giorni: ${r.giorni}. Pasti al giorno: ${r.pastiPerGiorno.join(", ")}.`,
    `Tempo massimo per pasto: ${r.minutiPerPasto} minuti.`,
    r.budgetSettimanaleEuro ? `Budget settimanale: ${r.budgetSettimanaleEuro} €.` : "",
    r.ingredienti.length ? `Ingredienti disponibili (usali in via prioritaria, puoi aggiungerne altri): ${r.ingredienti.join(", ")}.` : "",
    ...r.frequenze.map((f) => `"${f.alimento}" deve comparire in ${f.volteSettimana} giorni a settimana.`),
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

async function chiediJson(utente: string, apiKey: string): Promise<string> {
  const client = new Anthropic({ apiKey });
  const risposta = await client.messages.create({
    model: process.env.MANGIAMO_MODEL || "claude-sonnet-5-5",
    max_tokens: 8000,
    system: ISTRUZIONI,
    messages: [{ role: "user", content: utente }],
  });
  return risposta.content.map((b) => (b.type === "text" ? b.text : "")).join("");
}

export async function generaPiano(r: Richiesta, obiettivo: Macro, avvisiPrecedenti: Avviso[] = [], apiKey = ""): Promise<Piano> {
  return estraiPiano(await chiediJson(costruisciRichiesta(r, obiettivo, avvisiPrecedenti), risolviChiave(apiKey)));
}

export function estraiPasto(testo: string): Pasto {
  const inizio = testo.indexOf("{"), fine = testo.lastIndexOf("}");
  if (inizio < 0 || fine < 0) throw new Error("Risposta dell'IA senza JSON");
  return pastoSchema.parse(JSON.parse(testo.slice(inizio, fine + 1)));
}

/** Chiede un solo pasto alternativo, con calorie e macro simili. */
export async function sostituisciPasto(r: Richiesta, obiettivo: Macro, vecchio: Pasto, giorno: string, apiKey = ""): Promise<Pasto> {
  const utente = costruisciRichiesta(r, obiettivo) +
    `\n\nSostituisci SOLO il pasto "${vecchio.nome}" (${vecchio.tipo}, ${giorno}): ${vecchio.kcal} kcal, ` +
    `P ${vecchio.proteine} g, C ${vecchio.carboidrati} g, G ${vecchio.grassi} g. ` +
    `Proponi un piatto diverso, con valori simili e gli stessi vincoli. ` +
    `Rispondi con UN SOLO oggetto JSON di pasto (non il piano intero), con "tipo": "${vecchio.tipo}".`;
  return estraiPasto(await chiediJson(utente, risolviChiave(apiKey)));
}
