import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { giorniAttesi, type VincoliGiorno } from "./frequenze";
import { CATEGORIE } from "./qualita";
import { regolaStagione } from "./stagione";
import { regolaArchivio } from "./alimenti";
import { regolaPianiEsempio } from "./piani-esempio";
import { regolaPriorita } from "./priorita";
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

/**
 * La chiave dell'utente (intestazione) prevale su quella del server. Non viene mai registrata nei log.
 * La chiave di riserva del server si usa SOLO se è abilitata di proposito (USA_CHIAVE_SERVER=true): altrimenti chiunque raggiungesse l'app la userebbe a tue spese.
 */
export function risolviChiave(daUtente: string | null | undefined, daServer = process.env.USA_CHIAVE_SERVER === "true" ? process.env.ANTHROPIC_API_KEY : undefined): string {
  const k = (daUtente ?? "").trim() || (daServer ?? "").trim();
  if (!k) throw new ChiaveMancante("Chiave IA mancante");
  if (k.length > 300 || /\s/.test(k)) throw new ChiaveNonValida("Formato della chiave non valido");
  return k;
}

const REGOLE_QUALITA = `Regole di qualità, da rispettare sempre:
- Piatti reali e sensati della cucina italiana e mediterranea, con abbinamenti che si trovano davvero in tavola. Il nome del piatto dice ciò che contiene e ogni ingrediente nominato è nella lista.
- Pranzo e cena completi ed equilibrati: UNA sola fonte proteica principale (carne, pesce, uova oppure legumi), un carboidrato (pasta, riso, cereali, patate, pane), verdure e un grasso buono (olio extravergine, frutta secca). Mai due fonti proteiche animali nello stesso piatto (per esempio manzo e pollo, o carne e pesce), né carne con legumi.
- Colazione, spuntino e merenda leggeri: frutta, yogurt, latte o alternative vegetali, cereali integrali, frutta secca, pane.
- Porzioni realistiche in grammi (per esempio 150 g di pesce o carne, 70-90 g di pasta o riso a crudo, 200 g di verdure). Da 3 a 7 ingredienti per piatto, condimenti compresi.
- Varietà: MAI lo stesso pasto due volte nella settimana. Ogni piatto è diverso da tutti gli altri del piano, anche a colazione, spuntino e merenda: non basta cambiare il nome, cambia ingredienti principali e abbinamenti (per esempio non «Riso con lenticchie e verdure» in due pasti). Alterna le fonti proteiche.
- MAI nello stesso giorno, in pasti diversi, due volte lo stesso gruppo tra questi: carne, pesce, riso, pasta, formaggio, legumi, tonno o altro pesce in scatola (per esempio niente carne a pranzo e a cena, anche se diversa come pollo e manzo; niente pasta o riso a pranzo e a cena; niente formaggio in due pasti). Pranzo e cena hanno quindi gruppi diversi: per esempio carne a pranzo e pesce o legumi a cena, riso a pranzo e patate o pasta a cena. Per quanto possibile non ripetere nel giorno nemmeno altri alimenti uguali. Olio, sale, spezie e limone non contano.
- Varietà degli ingredienti: nella settimana una stessa fonte proteica (per esempio pollo, salmone, ceci) compare al massimo 2 volte, pasta e riso al massimo 3 volte, qualsiasi altro ingrediente (tranne latte, pane, yogurt e condimenti) al massimo 4 volte. Cambia anche verdure, cereali e frutta da un giorno all'altro: la stessa verdura o lo stesso ingrediente non compare mai in 3 giorni consecutivi (per esempio spinaci e broccoli non possono essere gli stessi da lunedì a mercoledì), alterna almeno 4-5 verdure diverse nella settimana; ogni giorno deve sembrare diverso dagli altri.
- Rispetta alimentazione, condizioni di salute, ingredienti disponibili e frequenze indicate. Non aggiungere o togliere ingredienti a un piatto per rispettare una regola: scegli un piatto adatto.`;

const FORMATO_PASTO = `{"tipo":"pranzo","nome":"Branzino al forno con patate e fagiolini","ingredienti":[{"nome":"branzino","grammi":150,"categoria":"pesce"}],"kcal":0,"proteine":0,"carboidrati":0,"grassi":0,"minuti":0,"costoEuro":0}`;
const NOTE_FORMATO = `Non scrivere ricette né procedimenti: solo piatto, ingredienti con quantità e valori nutrizionali. "categoria" è una sola tra: ${CATEGORIE.join(", ")}. Proteine, carboidrati e grassi sono in grammi per pasto; i numeri devono tornare: kcal = 4*proteine + 4*carboidrati + 9*grassi.`;

const ISTRUZIONI = `Sei un assistente per la pianificazione dei pasti con solide competenze di nutrizione, cucina italiana, rispondi in italiano.
Non sostituisci medico o dietista. Rispondi SOLO con JSON valido e compatto (una sola riga, senza indentazione né spazi inutili), senza testo attorno, in questa forma:
{"giorni":[{"nome":"Lunedì","pasti":[${FORMATO_PASTO}]}]}
${NOTE_FORMATO}
${REGOLE_QUALITA}`;

/** Per «legumi» vale ogni legume che si trova facilmente in commercio. */
export const ELENCO_LEGUMI = "Per «legumi» vale qualsiasi legume che si trova facilmente in commercio: fagioli borlotti, cannellini, neri e rossi, ceci, ceci neri, piselli, lenticchie (rosse, verdi, nere), cicerchie, fave, lupini, edamame. Usali tutti, variando il legume da un pasto all'altro (i fagiolini sono verdura, non legumi), e mai lo stesso piatto due volte.";

/** Regole su dove mettere gli alimenti obbligatori: pasti principali per primi, poi colazione, per ultimi spuntino e merenda. L'IA ragiona sulla distribuzione. */
export function gerarchiaObblighi(r: Richiesta): string {
  const richiesti = r.frequenze.reduce((t, f) => t + giorniAttesi(f.volteSettimana, r.giorni), 0);
  if (richiesti === 0) return "";
  const principaliAlGiorno = r.pastiPerGiorno.filter((t) => t === "pranzo" || t === "cena").length;
  const principali = principaliAlGiorno * r.giorni;
  const base = "GERARCHIA DEI PASTI (condizione non negoziabile): pranzo e cena sono i pasti principali, poi viene la colazione, per ultimi spuntino e merenda. " +
    "Gli alimenti obbligatori vanno messi prima di tutto nei pranzi e nelle cene, uno per pasto come ingrediente principale di un piatto reale, e ripartiti tra pranzo e cena " +
    "(per esempio un alimento obbligatorio 3 volte: due a pranzo e una a cena, o il contrario). Ragiona sul piano nel suo insieme: scegli tu quali pasti dedicare a ciascun alimento, per avere varietà ed equilibrio. ";
  if (richiesti <= principali) {
    return base + `Le presenze obbligatorie sono ${richiesti} e i pasti principali ${principali}: ` +
      (richiesti === principali ? "occupano tutti i pasti principali. " : `i restanti ${principali - richiesti} pasti principali li inventi tu, con piatti reali, equilibrati e vari, senza alimenti obbligatori. `) +
      "Colazione, spuntino e merenda NON devono contenere alimenti obbligatori.";
  }
  return base + `Le presenze obbligatorie sono ${richiesti} e i pasti principali ${principali}: i pasti principali sono tutti occupati dagli alimenti obbligatori; le ${richiesti - principali} presenze in più vanno ` +
    "prima a colazione, poi nello spuntino, per ultima nella merenda, sempre con piatti sensati.";
}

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
    r.piattiRecenti.length ? `Piani precedenti di questa persona (non riproporre questi piatti né le stesse combinazioni: cambia piatti e ingredienti principali, e se ripeti qualche alimento comune usalo in abbinamenti nuovi): ${r.piattiRecenti.join("; ")}.` : "",
    r.spunti.length ? `Per variare, ispirati in questo piano a: ${r.spunti.join("; ")}. Usa almeno alcuni di questi spunti in giorni diversi, senza tralasciare le regole di qualità.` : "",
    r.daEvitare.length ? `NON voglio MAI mangiare: ${r.daEvitare.join(", ")}. Questi alimenti e piatti non devono comparire in nessun pasto né come ingrediente, nemmeno in piccole quantità o come condimento (condizione non negoziabile).` : "",
    r.ingredienti.length ? `Ingredienti scelti dall'utente (usali tutti a rotazione nella settimana, in giorni diversi; puoi aggiungerne altri): ${r.ingredienti.join(", ")}.` : "",
    ...r.frequenze.map((f) => {
      if (!r.frequenzeTassative) return `"${f.alimento}" deve comparire in ${f.volteSettimana} giorni a settimana.`;
      const n = giorniAttesi(f.volteSettimana, r.giorni);
      return n === 0
        ? `OBBLIGATORIO: "${f.alimento}" NON deve comparire mai nel piano (condizione non negoziabile).`
        : `OBBLIGATORIO: "${f.alimento}" deve comparire in esattamente ${n} ${n === 1 ? "giorno" : "giorni"} su ${r.giorni} del piano, né di più né di meno, ` +
          `in giorni ben distanziati scelti da te (come ingrediente principale di un piatto adatto, mai come aggiunta a un piatto già scelto) e in nessun altro giorno (condizione non negoziabile).`;
    }),
    regolaStagione(r),
    regolaPriorita(r.priorita, { ideeWeb: r.ideeWeb, haDati: !!(r.archivioAlimenti?.length || r.pianiEsempio?.length || r.ingredienti.length) }),
    regolaArchivio(r.archivioAlimenti),
    regolaPianiEsempio(r.pianiEsempio, r.priorita),
    r.frequenzeTassative ? gerarchiaObblighi(r) : "",
    r.frequenze.some((f) => /^legum[ei]$/i.test(f.alimento.trim())) ? ELENCO_LEGUMI : "",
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
  compito: Compito; sistema: string; utente: string | Anthropic.Messages.ContentBlockParam[]; maxTokens: number; apiKey: string; scelte?: Scelte;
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

export function estraiOggetto(testo: string): unknown {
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

// ---------- Rifare un solo giorno (per rispettare gli obblighi con piatti veri) ----------

export const giornoSchema = z.object({ nome: z.string().max(40), pasti: z.array(pastoSchema).min(1).max(10) });
type GiornoPiano = Piano["giorni"][0];

/** Chiede all'IA di rifare un solo giorno, con ciò che deve e non deve contenere, senza ripetere i piatti degli altri giorni. */
export async function rigeneraGiorno(
  r: Richiesta, obiettivo: Macro, giorno: string, vincoli: VincoliGiorno, altriPiatti: string[], problemi: string[], apiKey = "", scelte: Scelte = {},
): Promise<{ giorno: GiornoPiano; uso: Consumo }> {
  const utente = costruisciRichiesta(r, obiettivo) +
    `\n\nCOMPITO ATTUALE: rifai SOLO il giorno ${giorno}, con questi pasti in quest'ordine: ${r.pastiPerGiorno.join(", ")}; circa ${obiettivo.kcal} kcal in totale. ` +
    (vincoli.includi.length
      ? `In questo giorno DEVONO comparire, come ingrediente principale di un piatto adatto: ${vincoli.includi.join(", ")}` +
        (vincoli.soloPrincipali ? ", ognuno in un pranzo o in una cena (un alimento per pasto principale, divisi tra pranzo e cena) e MAI in colazione, spuntino o merenda. " : ". ")
      : "") +
    (vincoli.soloPrincipali && !vincoli.includi.length ? "Colazione, spuntino e merenda non devono contenere alimenti obbligatori. " : "") +
    (vincoli.escludi.length ? `In questo giorno NON devono comparire in nessun pasto: ${vincoli.escludi.join(", ")}. ` : "") +
    (altriPiatti.length ? `Piatti già presenti negli altri giorni, non ripeterli: ${[...new Set(altriPiatti)].join("; ")}. ` : "") +
    (problemi.length ? `Il tentativo precedente aveva questi problemi, evitali: ${problemi.join("; ")}. ` : "") +
    `Ogni piatto deve essere reale, sensato ed equilibrato. Rispondi con UN SOLO oggetto JSON: {"nome":"${giorno}","pasti":[${FORMATO_PASTO}]}.`;
  const { testo, uso } = await chiedi({ compito: "piano", sistema: ISTRUZIONI, utente, maxTokens: MAX_TOKEN.giorno, apiKey: risolviChiave(apiKey), scelte });
  try {
    const g = giornoSchema.parse(estraiOggetto(testo));
    return { giorno: { ...g, nome: giorno }, uso };
  } catch { throw new RispostaNonValida("Giorno dell'IA non valido", uso); }
}
