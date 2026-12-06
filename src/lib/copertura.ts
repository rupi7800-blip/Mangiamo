/** Controllo: gli alimenti che l'utente ha inserito (archivio e ingredienti in casa) devono comparire davvero nel piano, a rotazione. */
const norm = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const radice = (w: string) => (w.length > 4 ? w.slice(0, -1) : w);
/** «porro» e «porri», «radicchio rosso» e «radicchio»: stesse parole, a meno della desinenza. */
const combacia = (a: string, b: string): boolean => {
  const x = norm(a).split(" ").map(radice), y = norm(b).split(" ").map(radice);
  return x.length > 0 && y.length > 0 && (x.every((w) => y.includes(w)) || y.every((w) => x.includes(w)));
};

export type Copertura = { nonUsati: string[]; richiesti: number; usati: number };

/**
 * Quanti alimenti dell'utente compaiono nel piano. Ne servono almeno l'80% di quelli che i pasti possono ospitare
 * (al massimo uno ogni due pasti, senza contare i pasti scritti dall'utente).
 */
export function coperturaAlimenti(
  piano: { giorni: { pasti: { manuale?: boolean; ingredienti: { nome: string }[] }[] }[] },
  alimenti: string[],
): Copertura {
  const nomi = [...new Set(alimenti.map((a) => a.trim()).filter(Boolean))];
  const pasti = piano.giorni.flatMap((g) => g.pasti).filter((p) => !p.manuale);
  const usati = new Set(pasti.flatMap((p) => p.ingredienti.map((i) => i.nome)));
  const nonUsati = nomi.filter((n) => ![...usati].some((u) => combacia(u, n)));
  const capienza = Math.max(1, Math.floor(pasti.length / 2));
  const richiesti = Math.ceil(Math.min(nomi.length, capienza) * 0.8);
  return { nonUsati, richiesti, usati: nomi.length - nonUsati.length };
}
