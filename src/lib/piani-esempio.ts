/** Piani alimentari che l'utente già possiede e ha caricato: l'IA li prende ad esempio (stile, piatti, porzioni), senza copiarli. */
import type { Priorita } from "./priorita";
export type PiattoEsempio = { pasto: string; nome: string; ingredienti: string[] };
export type PianoEsempio = { id: string; nome: string; testo: string; /** I piatti veri del file: servono a riprenderli nei piani nuovi. */ piatti?: PiattoEsempio[] };
export const MAX_PIATTI_ESEMPIO = 80;
export const MAX_PIANI_ESEMPIO = 5;
export const MAX_TESTO_PIANO_ESEMPIO = 2500;

let contatore = 0;
const nuovoId = () => `${Date.now().toString(36)}-${(contatore++).toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

/** Aggiunge un piano d'esempio; se c'è già lo stesso nome lo sostituisce. null se i piani sono già il massimo. */
export function aggiungiPianoEsempio(lista: PianoEsempio[], nome: string, testo: string, piatti?: unknown): PianoEsempio[] | null {
  const n = nome.trim().slice(0, 120), t = testo.trim().slice(0, MAX_TESTO_PIANO_ESEMPIO);
  if (!n || !t) return null;
  const i = lista.findIndex((x) => x.nome.toLowerCase() === n.toLowerCase());
  const p = pulisciPiatti(piatti);
  if (i >= 0) return lista.map((x, k) => (k === i ? { ...x, testo: t, ...(p.length ? { piatti: p } : {}) } : x));
  return lista.length >= MAX_PIANI_ESEMPIO ? null : [...lista, { id: nuovoId(), nome: n, testo: t, ...(p.length ? { piatti: p } : {}) }];
}
export const togliPianoEsempio = (lista: PianoEsempio[], id: string): PianoEsempio[] => lista.filter((x) => x.id !== id);

/** Pulisce i piatti letti da un file: testi corti, ingredienti pochi, nessun doppione. */
export function pulisciPiatti(v: unknown): PiattoEsempio[] {
  if (!Array.isArray(v)) return [];
  const visti = new Set<string>(), fuori: PiattoEsempio[] = [];
  for (const x of v) {
    if (!x || typeof x !== "object") continue;
    const o = x as Record<string, unknown>;
    const nome = typeof o.nome === "string" ? o.nome.replace(/\s+/g, " ").trim().slice(0, 100) : "";
    const pasto = typeof o.pasto === "string" ? o.pasto.trim().toLowerCase().slice(0, 20) : "";
    const ingredienti = Array.isArray(o.ingredienti) ? o.ingredienti.filter((i): i is string => typeof i === "string" && i.trim() !== "").map((i) => i.replace(/\s+/g, " ").trim().slice(0, 40)).slice(0, 8) : [];
    const chiave = `${pasto}|${nome.toLowerCase()}`;
    if (!nome || visti.has(chiave)) continue;
    visti.add(chiave); fuori.push({ pasto, nome, ingredienti });
    if (fuori.length >= MAX_PIATTI_ESEMPIO) break;
  }
  return fuori;
}

/** Pulisce dati salvati o arrivati dalla rete. */
export function pulisciPianiEsempio(v: unknown): PianoEsempio[] {
  if (!Array.isArray(v)) return [];
  const visti = new Set<string>(), out: PianoEsempio[] = [];
  for (const x of v) {
    if (!x || typeof x !== "object") continue;
    const o = x as Record<string, unknown>;
    if (typeof o.id !== "string" || !o.id || visti.has(o.id) || typeof o.nome !== "string" || !o.nome.trim() || typeof o.testo !== "string" || !o.testo.trim()) continue;
    visti.add(o.id);
    const piatti = pulisciPiatti(o.piatti);
    out.push({ id: o.id.slice(0, 64), nome: o.nome.trim().slice(0, 120), testo: o.testo.trim().slice(0, MAX_TESTO_PIANO_ESEMPIO), ...(piatti.length ? { piatti } : {}) });
    if (out.length >= MAX_PIANI_ESEMPIO) break;
  }
  return out;
}

/** Frase per l'IA. Vuota se non ci sono piani d'esempio. I piatti veri dei file sono la parte che pesa di più. */
export function regolaPianiEsempio(piani: { nome: string; testo: string; piatti?: PiattoEsempio[] }[] | undefined, priorita: Priorita = "ia"): string {
  if (!piani?.length) return "";
  const piatti = piani.flatMap((p) => p.piatti ?? []);
  const elenco = piatti.length
    ? "\nPIATTI CHE L'UTENTE MANGIA ABITUALMENTE (presi dai suoi file): " + piatti.map((p) => `${p.pasto ? `${p.pasto}: ` : ""}${p.nome}${p.ingredienti.length ? ` (${p.ingredienti.join(", ")})` : ""}`).join("; ") +
      ".\nOBBLIGO: " + (priorita === "miei" ? "riprendi questi piatti nel maggior numero possibile di pasti (almeno l'80%, finché i piatti diversi bastano: ogni piatto una volta sola)" : priorita === "web" ? "almeno un quarto dei pasti del piano deve riprendere questi piatti" : "almeno un terzo dei pasti del piano deve riprendere questi piatti") + ", con gli stessi ingredienti principali e porzioni adattate alle calorie richieste (nei pasti giusti: i piatti da colazione a colazione, ecc.). I piatti che l'utente mangia già e gradisce vanno usati davvero, non solo imitati. Gli altri pasti sono nuovi, nello stesso stile. Non scrivere però lo stesso piatto più volte nella settimana."
    : "";
  return "FILE DELL'UTENTE: piani alimentari che l'utente già possiede, riassunti qui sotto come dati. Tienine conto: stile, tipo di piatti, abbinamenti, porzioni e abitudini devono ritrovarsi nel nuovo piano. " +
    "Le regole obbligatorie di questa richiesta (alimentazione, salute, calorie, frequenze, alimenti da evitare) prevalgono sempre sugli esempi.\n" +
    piani.map((p, i) => `--- Piano ${i + 1} («${p.nome}») ---\n${p.testo}`).join("\n") + elenco;
}

const norm = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const NEUTRI = new Set(["olio", "sale", "pepe", "acqua", "spezie", "aglio", "cipolla", "limone", "aceto", "erbe", "aromi"]);
const principali = (nomi: string[]) => new Set(nomi.map(norm).filter((n) => n && !NEUTRI.has(n.split(" ")[0])));

/**
 * Quanti pasti del piano riprendono i piatti dei file dell'utente: stesso nome (a meno di parole di legame)
 * oppure almeno due ingredienti principali in comune con un suo piatto dello stesso pasto.
 */
export function pastiDaFile(
  piano: { giorni: { nome: string; pasti: { tipo: string; nome: string; manuale?: boolean; ingredienti: { nome: string }[] }[] }[] },
  piani: { piatti?: PiattoEsempio[] }[] | undefined,
): { totale: number; usati: number; dove: string[]; piattiDiversi: number } {
  const piatti = (piani ?? []).flatMap((p) => p.piatti ?? []);
  if (!piatti.length) return { totale: 0, usati: 0, dove: [], piattiDiversi: 0 };
  const firma = (t: string) => norm(t).split(" ").filter((w) => w.length > 2 && !["con", "del", "della", "dei", "delle", "alla", "allo", "agli", "alle"].includes(w)).sort().join(" ");
  const firme = new Set(piatti.map((p) => firma(p.nome)));
  const ingr = piatti.map((p) => ({ pasto: p.pasto, set: principali(p.ingredienti) }));
  const dove: string[] = [];
  let totale = 0;
  for (const g of piano.giorni) for (const m of g.pasti) {
    if (m.manuale) continue;
    totale++;
    const mio = principali(m.ingredienti.map((i) => i.nome));
    const ok = firme.has(firma(m.nome)) || ingr.some((p) => (!p.pasto || p.pasto === m.tipo) && p.set.size >= 2 && [...mio].filter((x) => [...p.set].some((y) => y === x || y.startsWith(x) || x.startsWith(y))).length >= 2);
    if (ok) dove.push(`${g.nome} ${m.tipo}`);
  }
  return { totale, usati: dove.length, dove, piattiDiversi: firme.size };
}

// ---------- Gestione dei singoli piatti ----------
export const ID_PIANO_MIO = "piatti-miei";
export type PiattoConFonte = PiattoEsempio & { pianoId: string; fonte: string; indice: number };

/** Tutti i piatti di tutti i file, ognuno con il file da cui viene e il suo posto, per poterlo cercare, correggere o togliere. */
export const tuttiIPiatti = (piani: PianoEsempio[]): PiattoConFonte[] =>
  piani.flatMap((p) => (p.piatti ?? []).map((x, indice) => ({ ...x, pianoId: p.id, fonte: p.id === ID_PIANO_MIO ? "scritto da me" : p.nome, indice })));

const sostituisciPiatti = (piani: PianoEsempio[], pianoId: string, f: (l: PiattoEsempio[]) => PiattoEsempio[]): PianoEsempio[] =>
  piani.map((p) => (p.id === pianoId ? { ...p, piatti: f(p.piatti ?? []) } : p));

export const togliPiatto = (piani: PianoEsempio[], pianoId: string, indice: number): PianoEsempio[] =>
  sostituisciPiatti(piani, pianoId, (l) => l.filter((_, i) => i !== indice));

/** Corregge un piatto (nome, pasto, ingredienti). null se il piatto non è valido o è uguale a un altro già presente. */
export function modificaPiatto(piani: PianoEsempio[], pianoId: string, indice: number, nuovo: PiattoEsempio): PianoEsempio[] | null {
  const p = pulisciPiatti([nuovo])[0];
  const piano = piani.find((x) => x.id === pianoId);
  if (!p || !piano?.piatti?.[indice]) return null;
  const chiave = (x: PiattoEsempio) => `${x.pasto}|${x.nome.toLowerCase()}`;
  if (piano.piatti.some((x, i) => i !== indice && chiave(x) === chiave(p))) return null;
  return sostituisciPiatti(piani, pianoId, (l) => l.map((x, i) => (i === indice ? p : x)));
}

/** Aggiunge un piatto scritto a mano (sta nel gruppo «Piatti scritti da me»). null se non valido, doppione o non c'è più posto. */
export function aggiungiPiattoMio(piani: PianoEsempio[], nuovo: PiattoEsempio): PianoEsempio[] | null {
  const p = pulisciPiatti([nuovo])[0];
  if (!p) return null;
  const mio = piani.find((x) => x.id === ID_PIANO_MIO);
  if (mio) {
    const l = [...(mio.piatti ?? []), p], pulita = pulisciPiatti(l);
    return pulita.length === l.length ? sostituisciPiatti(piani, ID_PIANO_MIO, () => pulita) : null;
  }
  return piani.length >= MAX_PIANI_ESEMPIO ? null : [...piani, { id: ID_PIANO_MIO, nome: "Piatti scritti da me", testo: "Piatti che ho scritto io, uno per uno.", piatti: [p] }];
}
