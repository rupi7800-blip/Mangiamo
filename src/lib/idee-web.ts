import { inInglese, leggiRicette, urlRicette } from "./ricerca";

/** Parole inglesi di partenza quando i dati dell'utente non ne suggeriscono (TheMealDB cerca per nome del piatto). */
const GENERICHE = ["chicken", "fish", "salmon", "pasta", "rice", "soup", "salad", "bean", "lentil", "egg", "beef", "pork", "vegetable", "potato", "tuna", "omelette"];
const TRADUCIBILI = new Set(inInglese("pollo manzo maiale agnello pesce salmone tonno uova riso pasta patate pomodoro ceci lenticchie fagioli piselli zucchine melanzane spinaci carote funghi formaggio zuppa insalata pane tacchino merluzzo farro orzo quinoa polenta risotto frittata avena yogurt broccoli peperoni cavolfiore".split(" ").join(" ")).split(" "));

/** Parole di ricerca: prima gli alimenti dell'utente che si sanno tradurre, poi quelle generiche; al massimo `n`, mescolate. */
export function paroleDaCercare(alimenti: string[], n = 4, casuale: () => number = Math.random): string[] {
  const dalUtente = [...new Set(alimenti.flatMap((a) => inInglese(a.toLowerCase().trim()).split(" ")).filter((w) => w.length > 2 && TRADUCIBILI.has(w) && /^[a-z]+$/.test(w)))];
  const mescola = <T,>(l: T[]) => l.map((x) => [casuale(), x] as const).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
  return [...mescola(dalUtente), ...mescola(GENERICHE)].filter((x, i, l) => l.indexOf(x) === i).slice(0, n);
}

/**
 * Ricette dai database gratuiti del web (TheMealDB) come spunti per l'IA: «Nome (ingrediente, ingrediente…)».
 * Parte solo una parola di cucina: nessun dato personale. Se il sito non risponde restituisce meno idee (o nessuna).
 */
export async function ideeDalWeb(alimenti: string[], prendi: (url: string) => Promise<unknown>, max = 20): Promise<string[]> {
  const parole = paroleDaCercare(alimenti);
  const liste = await Promise.all(parole.map(async (p) => { try { return leggiRicette(await prendi(urlRicette(p))); } catch { return []; } }));
  const viste = new Set<string>(), out: string[] = [];
  for (const r of liste.flatMap((l) => l.slice(0, 4))) {
    if (viste.has(r.titolo)) continue;
    viste.add(r.titolo);
    const ingredienti = r.ingredienti.map((i) => i.replace(/^[\d/.,\s]*(?:g|kg|ml|l|tbsp|tsp|cup|cups|oz|lb)?\s+/i, "").trim()).filter(Boolean).slice(0, 7);
    out.push(`${r.titolo}${ingredienti.length ? ` (${ingredienti.join(", ")})` : ""}`.slice(0, 200));
    if (out.length >= max) break;
  }
  return out;
}
