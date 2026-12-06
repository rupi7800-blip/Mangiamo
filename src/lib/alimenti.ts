import { STAGIONI, type Stagione } from "./stagione";

/**
 * Archivio degli alimenti scelti dall'utente. Resta salvato con i dati della persona e si toglie solo
 * quando l'utente lo chiede, alimento per alimento. Ogni alimento ha le stagioni in cui si usa
 * (nessuna stagione indicata = tutto l'anno). L'IA li usa per creare le combinazioni dei pasti.
 */
export type AlimentoArchivio = { id: string; nome: string; stagioni: Stagione[] };
export const MAX_ALIMENTI = 300;
export const MAX_NOME_ALIMENTO = 60;

let contatore = 0;
const nuovoIdAlimento = () => `${Date.now().toString(36)}-${(contatore++).toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

const ordina = (s: Iterable<string>): Stagione[] => STAGIONI.filter((x) => new Set(s).has(x));
const chiave = (nome: string) => nome.trim().replace(/\s+/g, " ").toLowerCase();

/** Prepara un alimento dal modulo; null se il nome manca. Quattro stagioni scelte equivalgono a tutto l'anno. */
export function preparaAlimento(nome: string, stagioni: string[]): AlimentoArchivio | null {
  const n = nome.trim().replace(/\s+/g, " ").slice(0, MAX_NOME_ALIMENTO);
  if (!n) return null;
  const s = ordina(stagioni);
  return { id: nuovoIdAlimento(), nome: n, stagioni: s.length === STAGIONI.length ? [] : s };
}

/** Aggiunge un alimento. Se esiste già lo stesso nome, ne aggiorna le stagioni (senza duplicati). null se l'archivio è pieno. */
export function aggiungiAlimento(lista: AlimentoArchivio[], a: AlimentoArchivio): AlimentoArchivio[] | null {
  const i = lista.findIndex((x) => chiave(x.nome) === chiave(a.nome));
  if (i >= 0) return lista.map((x, k) => (k === i ? { ...x, nome: a.nome, stagioni: a.stagioni } : x));
  return lista.length >= MAX_ALIMENTI ? null : [...lista, a];
}

/** Cambia le stagioni di un alimento già nell'archivio. */
export const cambiaStagioni = (lista: AlimentoArchivio[], id: string, stagioni: string[]): AlimentoArchivio[] =>
  lista.map((x) => { if (x.id !== id) return x; const s = ordina(stagioni); return { ...x, stagioni: s.length === STAGIONI.length ? [] : s }; });

/** Toglie un alimento: avviene solo per scelta esplicita dell'utente. */
export const togliAlimento = (lista: AlimentoArchivio[], id: string): AlimentoArchivio[] => lista.filter((x) => x.id !== id);

/** L'alimento va bene in quella stagione? Senza stagioni indicate vale tutto l'anno. */
export const disponibileIn = (a: Pick<AlimentoArchivio, "stagioni">, s: Stagione): boolean => a.stagioni.length === 0 || a.stagioni.includes(s);

export const descriviStagioni = (a: Pick<AlimentoArchivio, "stagioni">): string => (a.stagioni.length ? a.stagioni.join(", ") : "tutto l'anno");

/** Pulisce dati salvati o arrivati dalla rete: tiene solo alimenti ben formati, senza doppioni. */
export function pulisciAlimenti(v: unknown): AlimentoArchivio[] {
  if (!Array.isArray(v)) return [];
  const visti = new Set<string>(), nomi = new Set<string>();
  const out: AlimentoArchivio[] = [];
  for (const x of v) {
    if (!x || typeof x !== "object") continue;
    const o = x as Record<string, unknown>;
    if (typeof o.id !== "string" || !o.id || visti.has(o.id) || typeof o.nome !== "string" || !o.nome.trim()) continue;
    const nome = o.nome.trim().replace(/\s+/g, " ").slice(0, MAX_NOME_ALIMENTO);
    if (nomi.has(chiave(nome))) continue;
    visti.add(o.id); nomi.add(chiave(nome));
    const s = ordina(Array.isArray(o.stagioni) ? o.stagioni.filter((y): y is string => typeof y === "string") : []);
    out.push({ id: o.id.slice(0, 64), nome, stagioni: s.length === STAGIONI.length ? [] : s });
    if (out.length >= MAX_ALIMENTI) break;
  }
  return out;
}

/** Alimenti da dare all'IA: con la spunta dei prodotti di stagione solo quelli della stagione scelta. */
export function alimentiPerRichiesta(lista: AlimentoArchivio[], o: { soloStagione?: boolean; stagione?: Stagione }): { nome: string; stagioni: Stagione[] }[] {
  return lista
    .filter((a) => !(o.soloStagione && o.stagione) || disponibileIn(a, o.stagione!))
    .map((a) => ({ nome: a.nome, stagioni: a.stagioni }));
}

/** Frase per l'IA: gli alimenti dell'utente sono la base delle combinazioni. Vuota se l'archivio è vuoto. */
export function regolaArchivio(lista: { nome: string; stagioni: Stagione[] }[] | undefined): string {
  if (!lista?.length) return "";
  const elenco = lista.map((a) => `${a.nome} (${a.stagioni.length ? a.stagioni.join("/") : "tutto l'anno"})`).join("; ");
  return "ARCHIVIO ALIMENTI DELL'UTENTE: crea le combinazioni dei pasti partendo prima di tutto da questi alimenti, che l'utente ha scelto e di cui ha indicato la stagione: " +
    `${elenco}. Combinali in piatti reali, vari e senza ripetere lo stesso piatto; usa tutta la varietà dell'archivio, non sempre gli stessi: ruota gli alimenti, ognuno va usato almeno una volta nella settimana finché i pasti bastano (verdure comprese: porri, radicchio e le altre scelte dall'utente non vanno trascurate). ` +
    "Aggiungi alimenti che non sono nell'archivio solo se servono a completare un piatto o a rispettare le altre regole.";
}
