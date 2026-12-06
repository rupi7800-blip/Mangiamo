import type { Avviso } from "./bilancio";
import type { Piano } from "./schema";
import type { VoceSpesa } from "./spesa";
import type { Consumo } from "./modelli";
import { pulisciProdotti, type ProdottoSpesa } from "./prodotti";
import { TIPI_PASTO } from "./schema";
import { ripartoValido, type RipartoTesto } from "./riparto";
import { STAGIONI, ZONE, stagioneCorrente, type Stagione } from "./stagione";
import { pulisciStorico, scegliSpunti } from "./varieta";
import { pulisciDaEvitare, citaVoce } from "./da-evitare";
import { pulisciPastiFissi, type PastoFisso } from "./pasti-fissi";
import { pulisciPianiEsempio, type PianoEsempio } from "./piani-esempio";
import { pulisciPrezzi, type PrezzoReale } from "./spese-reali";
import { èPriorita } from "./priorita";
import { alimentiPerRichiesta, pulisciAlimenti, type AlimentoArchivio } from "./alimenti";

/** Valori dei campi del modulo di una persona (i numeri restano testo finché non si invia). */
export type Dati = {
  sesso: string; eta: string; peso: string; altezza: string; attivita: string; obiettivo: string;
  alimentazione: string; patologie: string[]; esigenze: string; kcal: string;
  pasti: string[]; giorni: string; minuti: string; budget: string; ingredienti: string; frequenze: string;
  frequenzeTassative: boolean; // le frequenze devono essere rispettate (obbligo)
  prodotti: ProdottoSpesa[]; // prodotti aggiunti a mano alla lista della spesa
  spese: PrezzoReale[]; // prezzi veri letti da scontrini e liste di spese (euro al chilo)
  riparto: RipartoTesto; // percentuali delle calorie per pasto scelte dall'utente (vuoto = quote di partenza)
  alimenti: AlimentoArchivio[]; // archivio degli alimenti dell'utente (con stagioni): resta finché non li toglie lui
  pianiEsempio: PianoEsempio[]; // piani alimentari già posseduti (caricati da file): l'IA li prende ad esempio
  soloStagione: boolean; // solo frutta e verdura di stagione
  stagione: string; // "" = quella di oggi
  zona: string; // "" = tutta Italia
  storicoPiatti: string[]; // piatti degli ultimi piani: non si riproppongono
  daEvitare: string[]; // alimenti o piatti che non vuole mangiare
  priorita: string; // da dove prendere i pasti: "miei" (dati dell'utente), "web" o "ia" (vale per tutta la famiglia)
  pastiFissi: PastoFisso[]; // pasti preferiti scritti dall'utente, con i giorni in cui mangiarli
  pastiFamiglia: string; // "diversi" | "uguali" | "quantita": come si preparano i pasti per più persone (vale per tutta la famiglia)
  incluso: boolean; // fa parte del piano e della spesa della famiglia (false = escluso dalla selezione)
};

export type Esito = {
  obiettivo: { kcal: number; proteineG: number; carboidratiG: number; grassiG: number };
  calorieAutomatiche: boolean; piano: Piano; avvisi: Avviso[]; spesa: VoceSpesa[]; nota: string;
  consumo?: Consumo; // token usati per questo piano (somma di tutte le chiamate)
  richiesta: unknown; // la richiesta con cui è stato creato, serve a "Cambia pasto"
};

export type Membro = { id: string; nome: string; dati: Dati; esito: Esito | null };

export const DATI_INIZIALI: Dati = {
  sesso: "uomo", eta: "40", peso: "75", altezza: "175", attivita: "moderata", obiettivo: "mantenere",
  alimentazione: "mediterranea", patologie: [], esigenze: "", kcal: "",
  pasti: ["colazione", "pranzo", "cena"], giorni: "7", minuti: "30", budget: "", ingredienti: "", frequenze: "", frequenzeTassative: false, prodotti: [], spese: [], riparto: {}, alimenti: [], pianiEsempio: [], soloStagione: false, stagione: "", zona: "", pastiFamiglia: "diversi", pastiFissi: [], daEvitare: [], priorita: "ia", storicoPiatti: [], incluso: true,
};

/** Identificativo UUID v4 (serve anche all'archivio online). */
export function nuovoId(): string {
  const c = globalThis.crypto;
  if (c?.randomUUID) return c.randomUUID();
  const b = c.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export function nuovoMembro(nome: string, dati: Dati = DATI_INIZIALI): Membro {
  return { id: nuovoId(), nome: nome.trim() || "Persona", dati: { ...dati, patologie: [], pasti: [...dati.pasti], prodotti: [], spese: [], riparto: {}, pastiFissi: [], daEvitare: [], storicoPiatti: [], alimenti: pulisciAlimenti(dati.alimenti), pianiEsempio: [], incluso: true }, esito: null };
}

const lista = (s: string) => s.split(",").map((x) => x.trim()).filter(Boolean);
const num = (s: string) => (s.trim() === "" ? undefined : Number(s.replace(",", ".")));

/** Numero di giorni del piano: sempre un intero da 1 a 7 (7 se manca o non è valido). */
export function giorniValidi(v: unknown): number {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n >= 1 ? Math.min(7, n) : 7;
}

/** Budget settimanale scritto nel modulo, se valido. */
export const budgetDi = (d: Dati): number | undefined => num(d.budget);

/** Trasforma i campi del modulo nel corpo della richiesta per l'API. */
/** `variaPerCasuale`: aggiunge qualche spunto a caso, per un piano diverso a ogni creazione (nei test si lascia spento). */
export function costruisciCorpo(d: Dati, variaPerCasuale = false) {
  const frequenze = lista(d.frequenze).map((s) => {
    const [alimento, volte] = s.split(":");
    const n = volte === undefined || volte.trim() === "" ? NaN : Math.round(Number(volte.replace(",", ".")));
    // Senza numero vale 1. Lo zero è uno zero: «pesce:0» significa mai. Più di 21 non ha senso (il massimo ammesso).
    return { alimento: alimento.trim(), volteSettimana: Number.isFinite(n) && n >= 0 ? Math.min(21, n) : 1 };
  });
  const pasti = TIPI_PASTO.filter((t) => d.pasti.includes(t));
  const riparto = ripartoValido(d.riparto, pasti);
  const stagione = ((STAGIONI as readonly string[]).includes(d.stagione) ? d.stagione : stagioneCorrente()) as Stagione;
  const pianiEsempio = pulisciPianiEsempio(d.pianiEsempio);
  const daEvitare = pulisciDaEvitare(d.daEvitare);
  const archivio = alimentiPerRichiesta(pulisciAlimenti(d.alimenti).filter((a) => !daEvitare.some((e) => citaVoce(a.nome, e))), { soloStagione: d.soloStagione === true, stagione });
  return {
    ...(riparto ? { ripartoPasti: riparto } : {}),
    profilo: { sesso: d.sesso, eta: num(d.eta), pesoKg: num(d.peso), altezzaCm: num(d.altezza), attivita: d.attivita, obiettivo: d.obiettivo },
    alimentazione: d.alimentazione, patologie: d.patologie, esigenze: d.esigenze.trim() || undefined,
    kcalManuali: num(d.kcal), piattiRecenti: pulisciStorico(d.storicoPiatti).slice(-42), ...(variaPerCasuale ? { spunti: scegliSpunti() } : {}), ingredienti: lista(d.ingredienti).filter((i) => !daEvitare.some((e) => citaVoce(i, e))), daEvitare,
    giorni: giorniValidi(d.giorni), pastiPerGiorno: pasti, minutiPerPasto: num(d.minuti) ?? 30,
    budgetSettimanaleEuro: num(d.budget),
    frequenze,
    ...(d.frequenzeTassative === true && frequenze.length > 0 ? { frequenzeTassative: true } : {}),
    ...(d.soloStagione === true ? {
      soloStagione: true,
      stagione,
      ...((ZONE as readonly string[]).includes(d.zona) ? { zona: d.zona } : {}),
    } : {}),
    priorita: èPriorita(d.priorita) ? d.priorita : "ia",
    ...(archivio.length ? { archivioAlimenti: archivio } : {}),
    ...(pianiEsempio.length ? { pianiEsempio: pianiEsempio.map(({ nome, testo, piatti }) => ({ nome, testo, ...(piatti?.length ? { piatti } : {}) })) } : {}),
  };
}

/** Persone che fanno parte del piano e della spesa della famiglia: tutte, tranne quelle tolte dalla selezione. */
export const membriDelNucleo = (membri: Membro[]): Membro[] => membri.filter((m) => m.dati.incluso !== false);

/** Unisce le liste della spesa di più persone. "Già in casa" solo se lo è per tutte. */
export function unisciSpesa(liste: VoceSpesa[][]): VoceSpesa[] {
  const m = new Map<string, VoceSpesa>();
  for (const l of liste)
    for (const v of l) {
      const x = m.get(v.nome);
      m.set(v.nome, x ? { nome: v.nome, grammi: x.grammi + v.grammi, giaDisponibile: x.giaDisponibile && v.giaDisponibile } : { ...v });
    }
  return [...m.values()].sort((a, b) => Number(a.giaDisponibile) - Number(b.giaDisponibile) || a.nome.localeCompare(b.nome, "it"));
}

/** Legge i dati salvati sul dispositivo, scartando ciò che non ha la forma attesa. */
export function leggiFamiglia(testo: string | null): { membri: Membro[]; attivo: string } | null {
  try {
    const o = JSON.parse(testo ?? "null");
    if (!o || !Array.isArray(o.membri) || o.membri.length === 0) return null;
    const membri: Membro[] = o.membri
      .filter((m: any) => m && typeof m.id === "string" && typeof m.nome === "string" && m.dati)
      .map((m: any) => ({ id: m.id, nome: m.nome, dati: { ...DATI_INIZIALI, ...m.dati, prodotti: pulisciProdotti(m.dati.prodotti), spese: pulisciPrezzi(m.dati.spese), alimenti: pulisciAlimenti(m.dati.alimenti), pianiEsempio: pulisciPianiEsempio(m.dati.pianiEsempio), pastiFissi: pulisciPastiFissi(m.dati.pastiFissi), daEvitare: pulisciDaEvitare(m.dati.daEvitare), storicoPiatti: pulisciStorico(m.dati.storicoPiatti), incluso: m.dati.incluso !== false }, esito: m.esito ?? null }));
    if (!membri.length) return null;
    return { membri, attivo: membri.some((m) => m.id === o.attivo) ? o.attivo : membri[0].id };
  } catch { return null; }
}
