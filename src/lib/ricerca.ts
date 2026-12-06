import { stagioneCorrente, stagioniDi, type Stagione, type Zona } from "./stagione";

/**
 * Ricerca su siti e database gratuiti di cucina e alimentazione, senza chiavi né iscrizioni:
 * - Open Food Facts (prodotti confezionati, valori nutrizionali e Nutri-Score; banca dati aperta);
 * - TheMealDB (ricette di tutto il mondo; in inglese);
 * - Wikipedia in italiano (schede sugli alimenti e sull'alimentazione).
 * Le richieste partono dal server dell'app, solo verso questi indirizzi fissi, e contengono soltanto la parola cercata.
 */
export const FONTI = [
  { id: "prodotti", nome: "Prodotti e valori nutrizionali", sito: "Open Food Facts", url: "https://world.openfoodfacts.org" },
  { id: "ricette", nome: "Ricette", sito: "TheMealDB", url: "https://www.themealdb.com" },
  { id: "guide", nome: "Schede su alimenti e alimentazione", sito: "Wikipedia", url: "https://it.wikipedia.org" },
] as const;
export type FonteId = (typeof FONTI)[number]["id"];
export const èFonte = (x: unknown): x is FonteId => FONTI.some((f) => f.id === x);

export const MAX_RICERCA = 60;
export const MAX_RISULTATI = 8;
/** Gli unici indirizzi che il server può chiamare per le ricerche. */
export const HOST_AMMESSI = ["world.openfoodfacts.org", "www.themealdb.com", "it.wikipedia.org", "images.openfoodfacts.org"] as const;

export type Prodotto = {
  tipo: "prodotto"; fonte: string; titolo: string; marca?: string; quantita?: string; url: string; immagine?: string; nutriscore?: string;
  per100g: { kcal?: number; proteine?: number; carboidrati?: number; grassi?: number; zuccheri?: number; fibre?: number; sale?: number };
};
export type Ricetta = { tipo: "ricetta"; fonte: string; titolo: string; categoria?: string; origine?: string; url: string; immagine?: string; ingredienti: string[] };
export type Scheda = { tipo: "scheda"; fonte: string; titolo: string; testo: string; url: string; immagine?: string };
export type Risultato = Prodotto | Ricetta | Scheda;
export type Esito = { fonte: FonteId; risultati: Risultato[]; errore?: string };

/** Solo indirizzi https verso i siti ammessi: i dati arrivano da fuori e non si fidano. */
export function urlSicuro(v: unknown): string | undefined {
  if (typeof v !== "string") return undefined;
  try {
    const u = new URL(v);
    return u.protocol === "https:" && (HOST_AMMESSI as readonly string[]).includes(u.hostname) ? u.href : undefined;
  } catch { return undefined; }
}
const testo = (v: unknown, max = 200): string | undefined => (typeof v === "string" && v.trim() ? v.replace(/\s+/g, " ").trim().slice(0, max) : undefined);
const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? Math.round(v * 10) / 10 : undefined);

/** Pulisce la parola cercata. */
export const pulisciRicerca = (q: unknown): string => (typeof q === "string" ? q.replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, MAX_RICERCA) : "");

/** Parole di cucina italiane con il loro nome inglese, per cercare le ricette di TheMealDB. */
const IN_INGLESE: Record<string, string> = {
  pollo: "chicken", manzo: "beef", maiale: "pork", agnello: "lamb", pesce: "fish", salmone: "salmon", tonno: "tuna", gamberi: "prawn", uova: "egg", uovo: "egg",
  riso: "rice", pasta: "pasta", patate: "potato", patata: "potato", pomodoro: "tomato", pomodori: "tomato", ceci: "chickpea", lenticchie: "lentil", fagioli: "bean", piselli: "pea",
  zucchine: "zucchini", melanzane: "aubergine", spinaci: "spinach", carote: "carrot", cipolla: "onion", funghi: "mushroom", formaggio: "cheese", latte: "milk",
  mele: "apple", mela: "apple", limone: "lemon", arance: "orange", zuppa: "soup", insalata: "salad", torta: "cake", pane: "bread", pizza: "pizza", lasagne: "lasagne",
  carciofi: "artichoke", asparagi: "asparagus", zucca: "pumpkin", cavolo: "cabbage", fragole: "strawberry", pesche: "peach", banane: "banana", noci: "walnut", mandorle: "almond",
  merluzzo: "cod", sgombro: "mackerel", tacchino: "turkey", coniglio: "rabbit", vitello: "veal", farro: "spelt", orzo: "barley", quinoa: "quinoa", hummus: "hummus", polenta: "polenta",
  risotto: "risotto", frittata: "omelette", minestrone: "soup", avena: "oat", yogurt: "yogurt", cavolfiore: "cauliflower", broccoli: "broccoli", peperoni: "pepper",
};
export const inInglese = (q: string): string => q.toLowerCase().split(/\s+/).map((w) => IN_INGLESE[w] ?? w).join(" ");

// ---------- Indirizzi ----------
const enc = encodeURIComponent;
export const urlProdotti = (q: string) =>
  `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${enc(q)}&search_simple=1&action=process&json=1&page_size=${MAX_RISULTATI}&lc=it&fields=code,product_name,product_name_it,brands,quantity,nutriscore_grade,nutriments,image_front_small_url`;
export const urlRicette = (q: string) => `https://www.themealdb.com/api/json/v1/1/search.php?s=${enc(inInglese(q))}`;
export const urlGuide = (q: string) =>
  `https://it.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${enc(q)}&gsrlimit=${MAX_RISULTATI}&prop=extracts%7Cpageimages%7Cinfo&exintro=1&explaintext=1&exchars=350&piprop=thumbnail&pithumbsize=120&inprop=url&format=json&origin=*`;
export const urlFonte = (f: FonteId, q: string) => (f === "prodotti" ? urlProdotti(q) : f === "ricette" ? urlRicette(q) : urlGuide(q));

// ---------- Lettura delle risposte ----------
export function leggiProdotti(j: unknown): Prodotto[] {
  const lista = Array.isArray((j as any)?.products) ? (j as any).products : [];
  const fuori: Prodotto[] = [];
  for (const p of lista.slice(0, MAX_RISULTATI)) {
    const titolo = testo(p?.product_name_it) ?? testo(p?.product_name, 120);
    const codice = typeof p?.code === "string" && /^\d{4,20}$/.test(p.code) ? p.code : undefined;
    if (!titolo || !codice) continue;
    const n = p.nutriments ?? {};
    const grado = typeof p.nutriscore_grade === "string" && /^[a-e]$/i.test(p.nutriscore_grade) ? p.nutriscore_grade.toUpperCase() : undefined;
    fuori.push({
      tipo: "prodotto", fonte: "Open Food Facts", titolo, marca: testo(p.brands, 60), quantita: testo(p.quantity, 30), nutriscore: grado,
      url: `https://world.openfoodfacts.org/product/${codice}`, immagine: urlSicuro(p.image_front_small_url),
      per100g: { kcal: num(n["energy-kcal_100g"]), proteine: num(n["proteins_100g"]), carboidrati: num(n["carbohydrates_100g"]), grassi: num(n["fat_100g"]), zuccheri: num(n["sugars_100g"]), fibre: num(n["fiber_100g"]), sale: num(n["salt_100g"]) },
    });
  }
  return fuori;
}

export function leggiRicette(j: unknown): Ricetta[] {
  const lista = Array.isArray((j as any)?.meals) ? (j as any).meals : [];
  const fuori: Ricetta[] = [];
  for (const m of lista.slice(0, MAX_RISULTATI)) {
    const titolo = testo(m?.strMeal, 120), id = typeof m?.idMeal === "string" && /^\d{1,10}$/.test(m.idMeal) ? m.idMeal : undefined;
    if (!titolo || !id) continue;
    const ingredienti: string[] = [];
    for (let i = 1; i <= 20; i++) {
      const nome = testo(m[`strIngredient${i}`], 60);
      if (nome) ingredienti.push([testo(m[`strMeasure${i}`], 30), nome].filter(Boolean).join(" "));
    }
    fuori.push({ tipo: "ricetta", fonte: "TheMealDB", titolo, categoria: testo(m.strCategory, 40), origine: testo(m.strArea, 40), url: `https://www.themealdb.com/meal/${id}`, immagine: urlSicuro(m.strMealThumb), ingredienti });
  }
  return fuori;
}

export function leggiGuide(j: unknown): Scheda[] {
  const pagine = Object.values((j as any)?.query?.pages ?? {}) as any[];
  return pagine
    .sort((a, b) => (a?.index ?? 99) - (b?.index ?? 99))
    .slice(0, MAX_RISULTATI)
    .flatMap((p): Scheda[] => {
      const titolo = testo(p?.title, 120), t = testo(p?.extract, 400), url = urlSicuro(p?.fullurl);
      return titolo && t && url ? [{ tipo: "scheda", fonte: "Wikipedia", titolo, testo: t, url, immagine: urlSicuro(p?.thumbnail?.source) }] : [];
    });
}

const LETTORI: Record<FonteId, (j: unknown) => Risultato[]> = { prodotti: leggiProdotti, ricette: leggiRicette, guide: leggiGuide };

/** Stagione dell'alimento cercato (se è frutta o verdura fresca), per dire subito se è di stagione. */
export function stagionalita(q: string, oggi: Date = new Date(), zona?: Zona): { nome: string; stagioni: Stagione[]; adesso: boolean } | null {
  const r = stagioniDi(q, zona);
  return r ? { ...r, adesso: r.stagioni.includes(stagioneCorrente(oggi)) } : null;
}

/**
 * Cerca su tutte le fonti scelte, in parallelo. Se una fonte non risponde le altre danno comunque il loro risultato.
 * `prendi` scarica un indirizzo e restituisce il JSON (sul server ha un tempo massimo; nell'anteprima è il browser).
 */
export async function cerca(q: string, fonti: FonteId[], prendi: (url: string) => Promise<unknown>): Promise<{ domanda: string; esiti: Esito[]; stagione: ReturnType<typeof stagionalita> }> {
  const domanda = pulisciRicerca(q);
  const scelte = [...new Set(fonti.filter(èFonte))];
  const esiti = await Promise.all(scelte.map(async (f): Promise<Esito> => {
    try { return { fonte: f, risultati: LETTORI[f](await prendi(urlFonte(f, domanda))) }; }
    catch { return { fonte: f, risultati: [], errore: "Il sito non ha risposto: riprova tra poco." }; }
  }));
  return { domanda, esiti, stagione: stagionalita(domanda) };
}
