import type { VoceSpesa } from "./spesa";

/** Prodotti che l'utente aggiunge alla lista della spesa (oltre agli ingredienti del piano). */
export const UNITA = ["g", "kg", "ml", "l", "pz"] as const;
export type ProdottoSpesa = { id: string; nome: string; quantita?: number; unita?: string; preso?: boolean };
export const MAX_PRODOTTI = 100;
export const MAX_NOME_PRODOTTO = 60;

let contatore = 0;
const nuovoIdProdotto = () => `${Date.now().toString(36)}-${(contatore++).toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

/** Prepara un prodotto dai campi del modulo; null se il nome manca o la quantità non è valida. */
export function preparaProdotto(nome: string, quantita: string, unita: string): ProdottoSpesa | null {
  const n = nome.trim().replace(/\s+/g, " ").slice(0, MAX_NOME_PRODOTTO);
  if (!n) return null;
  const q = quantita.trim() === "" ? undefined : Number(quantita.trim().replace(",", "."));
  if (q !== undefined && !(Number.isFinite(q) && q > 0 && q <= 100000)) return null;
  const u = q !== undefined && (UNITA as readonly string[]).includes(unita) ? unita : undefined;
  return { id: nuovoIdProdotto(), nome: n, ...(q !== undefined ? { quantita: q } : {}), ...(u ? { unita: u } : {}) };
}

/** Aggiunge un prodotto. Se c'è già lo stesso (nome e unità) ne somma la quantità. null se la lista è piena. */
export function aggiungiProdotto(lista: ProdottoSpesa[], p: ProdottoSpesa): ProdottoSpesa[] | null {
  const chiave = (x: ProdottoSpesa) => x.nome.toLowerCase();
  const uguale = lista.findIndex((x) => chiave(x) === chiave(p) && (x.unita ?? "") === (p.unita ?? "") && !x.preso
    && (x.quantita === undefined) === (p.quantita === undefined));
  if (uguale >= 0) {
    return lista.map((x, i) => (i === uguale && p.quantita !== undefined ? { ...x, quantita: Math.round(((x.quantita ?? 0) + p.quantita) * 1000) / 1000 } : x));
  }
  return lista.length >= MAX_PRODOTTI ? null : [...lista, p];
}

/** "latte 1,5 l", "caffè", "uova 6 pz". */
export function descriviProdotto(p: ProdottoSpesa): string {
  const q = p.quantita !== undefined ? String(p.quantita).replace(".", ",") : "";
  return [p.nome, q, q ? p.unita ?? "" : ""].filter(Boolean).join(" ");
}

/** Pulisce dati salvati o arrivati dalla rete: tiene solo prodotti ben formati. */
export function pulisciProdotti(v: unknown): ProdottoSpesa[] {
  if (!Array.isArray(v)) return [];
  const visti = new Set<string>();
  const out: ProdottoSpesa[] = [];
  for (const x of v) {
    if (!x || typeof x !== "object") continue;
    const o = x as Record<string, unknown>;
    if (typeof o.id !== "string" || !o.id || visti.has(o.id) || typeof o.nome !== "string" || !o.nome.trim()) continue;
    visti.add(o.id);
    const q = typeof o.quantita === "number" && Number.isFinite(o.quantita) && o.quantita > 0 ? o.quantita : undefined;
    out.push({
      id: o.id.slice(0, 64), nome: o.nome.trim().slice(0, MAX_NOME_PRODOTTO),
      ...(q !== undefined ? { quantita: q } : {}),
      ...(q !== undefined && typeof o.unita === "string" && (UNITA as readonly string[]).includes(o.unita) ? { unita: o.unita } : {}),
      ...(o.preso === true ? { preso: true } : {}),
    });
    if (out.length >= MAX_PRODOTTI) break;
  }
  return out;
}

/** Testo da copiare: ingredienti del piano non ancora in casa, più i prodotti non ancora presi. */
export function testoSpesa(voci: VoceSpesa[], prodotti: ProdottoSpesa[], totale?: string): string {
  return [
    ...voci.filter((v) => !v.giaDisponibile).map((v) => `${v.nome}: ${v.grammi} g`),
    ...prodotti.filter((p) => !p.preso).map(descriviProdotto),
    ...(totale ? [`Totale stimato: ${totale}`] : []),
  ].join("\n");
}
