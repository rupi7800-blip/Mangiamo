import { afterEach, describe, expect, it, vi } from "vitest";
import { cerca, inInglese, leggiGuide, leggiProdotti, leggiRicette, pulisciRicerca, stagionalita, urlGuide, urlProdotti, urlRicette, urlSicuro } from "./ricerca";
import { stagioniDi } from "./stagione";
import { POST } from "@/app/api/cerca/route";
import { azzeraLimiti } from "./protezione";

const OFF = { products: [
  { code: "3083681085860", product_name: "Pois chiches", product_name_it: "Ceci al naturale", brands: "Bonduelle", quantity: "400 g", nutriscore_grade: "a", image_front_small_url: "https://images.openfoodfacts.org/x.jpg", nutriments: { "energy-kcal_100g": 120, "proteins_100g": 7.04, "carbohydrates_100g": 14, "fat_100g": 2.5, "sugars_100g": 0.5, "fiber_100g": 5, "salt_100g": 0.6 } },
  { code: "abc", product_name: "Codice strano" }, { code: "123456", product_name: "" }, null,
] };
const MEAL = { meals: [{ idMeal: "52795", strMeal: "Chicken Handi", strCategory: "Chicken", strArea: "India", strMealThumb: "https://www.themealdb.com/images/a.jpg", strIngredient1: "Chicken", strMeasure1: "1.2 kg", strIngredient2: "Onion", strMeasure2: " ", strIngredient3: "" }, { idMeal: "x", strMeal: "Senza id" }] };
const WIKI = { query: { pages: { "2": { title: "Zuppa", index: 2, extract: "Una zuppa è…", fullurl: "https://it.wikipedia.org/wiki/Zuppa" }, "1": { title: "Cece", index: 1, extract: "Il cece è un legume.", fullurl: "https://it.wikipedia.org/wiki/Cece", thumbnail: { source: "https://upload.wikimedia.org/x.jpg" } }, "3": { title: "Pericolo", index: 3, extract: "x", fullurl: "https://evil.example/x" } } } };

describe("ricerca su siti gratuiti", () => {
  it("legge i prodotti di Open Food Facts e scarta i dati incompleti", () => {
    const p = leggiProdotti(OFF);
    expect(p).toHaveLength(1);
    expect(p[0]).toMatchObject({ titolo: "Ceci al naturale", marca: "Bonduelle", nutriscore: "A", url: "https://world.openfoodfacts.org/product/3083681085860", per100g: { kcal: 120, proteine: 7, grassi: 2.5 } });
    expect(p[0].immagine).toBe("https://images.openfoodfacts.org/x.jpg");
    expect(leggiProdotti({})).toEqual([]);
  });
  it("legge le ricette di TheMealDB con gli ingredienti e le misure", () => {
    const r = leggiRicette(MEAL);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ titolo: "Chicken Handi", origine: "India", url: "https://www.themealdb.com/meal/52795", ingredienti: ["1.2 kg Chicken", "Onion"] });
    expect(leggiRicette({ meals: null })).toEqual([]);
  });
  it("legge le schede di Wikipedia in ordine e accetta solo indirizzi dei siti ammessi", () => {
    const g = leggiGuide(WIKI);
    expect(g.map((x) => x.titolo)).toEqual(["Cece", "Zuppa"]);
    expect(g[0].immagine).toBeUndefined(); // upload.wikimedia.org non è un host ammesso
    expect(urlSicuro("http://it.wikipedia.org/x")).toBeUndefined();
    expect(urlSicuro("https://evil.example/x")).toBeUndefined();
    expect(urlSicuro("https://it.wikipedia.org/wiki/Cece")).toBeTruthy();
  });
  it("pulisce la ricerca, traduce per le ricette e costruisce indirizzi con la sola parola cercata", () => {
    expect(pulisciRicerca("  ceci <b>e\n lenticchie ")).toBe("ceci b e lenticchie");
    expect(pulisciRicerca(5)).toBe("");
    expect(inInglese("pollo con riso")).toBe("chicken con rice");
    expect(urlRicette("pollo")).toContain("s=chicken");
    expect(urlProdotti("a&b=c")).toContain("search_terms=a%26b%3Dc");
    expect(urlGuide("ceci")).toContain("gsrsearch=ceci");
  });
  it("una fonte che non risponde non blocca le altre", async () => {
    const r = await cerca("ceci", ["prodotti", "ricette", "guide", "guide"], async (url) => {
      if (url.includes("themealdb")) throw new Error("giù");
      return url.includes("openfoodfacts") ? OFF : WIKI;
    });
    expect(r.esiti.map((e) => e.fonte)).toEqual(["prodotti", "ricette", "guide"]);
    expect(r.esiti[1]).toMatchObject({ risultati: [], errore: expect.stringContaining("non ha risposto") });
    expect(r.esiti[0].risultati).toHaveLength(1);
  });
  it("dice se frutta e verdura sono di stagione", () => {
    expect(stagioniDi("carciofi")?.stagioni).toContain("primavera");
    expect(stagioniDi("pomodori pelati")).toBeNull(); // lavorato
    expect(stagionalita("fragole", new Date(2026, 4, 10))).toMatchObject({ nome: "fragole", adesso: true });
    expect(stagionalita("fragole", new Date(2026, 11, 10))).toMatchObject({ adesso: false });
    expect(stagionalita("riso")).toBeNull();
  });
});

describe("API cerca", () => {
  afterEach(() => { vi.unstubAllGlobals(); azzeraLimiti(); });
  const chiama = (corpo: unknown) => POST(new Request("http://localhost/api/cerca", { method: "POST", headers: { "content-type": "application/json", host: "localhost" }, body: JSON.stringify(corpo) }));
  it("chiama solo i siti ammessi e restituisce i risultati", async () => {
    const visti: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => { visti.push(new URL(url).hostname); return new Response(JSON.stringify(url.includes("themealdb") ? MEAL : url.includes("wikipedia") ? WIKI : OFF)); }));
    const res = await chiama({ q: "ceci", fonti: ["prodotti", "ricette", "guide"] });
    expect(res.status).toBe(200);
    const j = await res.json();
    expect(j.esiti.map((e: { risultati: unknown[] }) => e.risultati.length)).toEqual([1, 1, 2]);
    expect(new Set(visti)).toEqual(new Set(["world.openfoodfacts.org", "www.themealdb.com", "it.wikipedia.org"]));
  });
  it("rifiuta richieste non valide e non inoltra nulla", async () => {
    const f = vi.fn(); vi.stubGlobal("fetch", f);
    expect((await chiama({ q: "a", fonti: ["prodotti"] })).status).toBe(400);
    expect((await chiama({ q: "ceci", fonti: [] })).status).toBe(400);
    expect((await chiama({ q: "ceci", fonti: ["https://evil.example"] })).status).toBe(400);
    expect(f).not.toHaveBeenCalled();
  });
  it("se un sito dà errore lo segnala e risponde comunque", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("x", { status: 503 })));
    const res = await chiama({ q: "fagioli borlotti", fonti: ["prodotti"] });
    expect(res.status).toBe(200);
    expect((await res.json()).esiti[0].errore).toBeTruthy();
  });
});
