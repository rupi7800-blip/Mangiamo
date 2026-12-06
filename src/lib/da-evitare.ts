import type { Piano } from "./schema";

/** Alimenti o piatti che la persona non vuole mangiare. */
export const MAX_DA_EVITARE = 60;
export const MAX_NOME_DA_EVITARE = 60;

/** Suggerimenti da toccare per aggiungere in fretta. */
export const SUGGERIMENTI_DA_EVITARE = ["pesce", "carne di maiale", "uova", "latticini", "frutta secca", "funghi", "cipolla", "piccante", "fegato", "melanzane"] as const;

export const normalizza = (t: string) =>
  t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Legge l'elenco salvato: testi puliti, senza doppioni e con un limite. */
export function pulisciDaEvitare(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  const visti = new Set<string>(), fuori: string[] = [];
  for (const x of v) {
    if (typeof x !== "string") continue;
    const t = x.replace(/\s+/g, " ").trim().slice(0, MAX_NOME_DA_EVITARE), n = normalizza(t);
    if (!n || visti.has(n)) continue;
    visti.add(n); fuori.push(t);
    if (fuori.length >= MAX_DA_EVITARE) break;
  }
  return fuori;
}

/** Aggiunge un voce; null se è vuota o già presente, o se l'elenco è pieno. */
export function aggiungiDaEvitare(elenco: string[], testo: string): string[] | null {
  const nuovo = pulisciDaEvitare([testo])[0];
  if (!nuovo || elenco.length >= MAX_DA_EVITARE || elenco.some((x) => normalizza(x) === normalizza(nuovo))) return null;
  return [...elenco, nuovo];
}

/** Il testo contiene la voce come parola o come inizio di parola ("riso" trova "risotto", non "friso"). */
export function citaVoce(testo: string, voce: string): boolean {
  const v = normalizza(voce);
  if (!v) return false;
  return (` ${normalizza(testo)}`).includes(` ${v}`);
}

/** Pasti del piano (non scritti dall'utente) che contengono qualcosa da evitare: giorno, pasto e voce. */
export function trovaDaEvitare(piano: Piano, elenco: string[]): { giorno: string; pasto: string; voce: string }[] {
  const trovati: { giorno: string; pasto: string; voce: string }[] = [];
  if (!elenco.length) return trovati;
  for (const g of piano.giorni) for (const p of g.pasti) {
    if (p.manuale) continue; // i pasti scritti dall'utente li ha voluti lui
    const voce = elenco.find((e) => citaVoce(p.nome, e) || p.ingredienti.some((i) => citaVoce(i.nome, e) || (!!i.categoria && citaVoce(i.categoria, e))));
    if (voce) trovati.push({ giorno: g.nome, pasto: `${p.tipo} «${p.nome}»`, voce });
  }
  return trovati;
}
