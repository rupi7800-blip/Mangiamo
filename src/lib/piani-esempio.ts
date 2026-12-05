/** Piani alimentari che l'utente già possiede e ha caricato: l'IA li prende ad esempio (stile, piatti, porzioni), senza copiarli. */
export type PianoEsempio = { id: string; nome: string; testo: string };
export const MAX_PIANI_ESEMPIO = 5;
export const MAX_TESTO_PIANO_ESEMPIO = 2500;

let contatore = 0;
const nuovoId = () => `${Date.now().toString(36)}-${(contatore++).toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

/** Aggiunge un piano d'esempio; se c'è già lo stesso nome lo sostituisce. null se i piani sono già il massimo. */
export function aggiungiPianoEsempio(lista: PianoEsempio[], nome: string, testo: string): PianoEsempio[] | null {
  const n = nome.trim().slice(0, 120), t = testo.trim().slice(0, MAX_TESTO_PIANO_ESEMPIO);
  if (!n || !t) return null;
  const i = lista.findIndex((x) => x.nome.toLowerCase() === n.toLowerCase());
  if (i >= 0) return lista.map((x, k) => (k === i ? { ...x, testo: t } : x));
  return lista.length >= MAX_PIANI_ESEMPIO ? null : [...lista, { id: nuovoId(), nome: n, testo: t }];
}
export const togliPianoEsempio = (lista: PianoEsempio[], id: string): PianoEsempio[] => lista.filter((x) => x.id !== id);

/** Pulisce dati salvati o arrivati dalla rete. */
export function pulisciPianiEsempio(v: unknown): PianoEsempio[] {
  if (!Array.isArray(v)) return [];
  const visti = new Set<string>(), out: PianoEsempio[] = [];
  for (const x of v) {
    if (!x || typeof x !== "object") continue;
    const o = x as Record<string, unknown>;
    if (typeof o.id !== "string" || !o.id || visti.has(o.id) || typeof o.nome !== "string" || !o.nome.trim() || typeof o.testo !== "string" || !o.testo.trim()) continue;
    visti.add(o.id);
    out.push({ id: o.id.slice(0, 64), nome: o.nome.trim().slice(0, 120), testo: o.testo.trim().slice(0, MAX_TESTO_PIANO_ESEMPIO) });
    if (out.length >= MAX_PIANI_ESEMPIO) break;
  }
  return out;
}

/** Frase per l'IA. Vuota se non ci sono piani d'esempio. */
export function regolaPianiEsempio(piani: { nome: string; testo: string }[] | undefined): string {
  if (!piani?.length) return "";
  return "PIANI DI RIFERIMENTO DELL'UTENTE (piani alimentari che l'utente già possiede, riassunti qui sotto come dati): prendili ad esempio per stile, tipo di piatti, abbinamenti, porzioni e abitudini, " +
    "ma NON copiarli alla lettera: crea piatti nuovi nello stesso spirito e rispetta comunque tutte le regole obbligatorie di questa richiesta, che prevalgono sugli esempi.\n" +
    piani.map((p, i) => `--- Piano ${i + 1} («${p.nome}») ---\n${p.testo}`).join("\n");
}
