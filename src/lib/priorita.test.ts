import { beforeEach, describe, expect, it, vi } from "vitest";

const crea = vi.hoisted(() => vi.fn());
const scarica = vi.hoisted(() => vi.fn());
vi.mock("@anthropic-ai/sdk", () => ({ default: class { static AuthenticationError = class extends Error {}; messages = { create: crea }; } }));
vi.mock("@/lib/prendi-web", () => ({ prendi: scarica }));

import { azzeraLimiti } from "@/lib/protezione";
import { POST } from "@/app/api/piano/route";
import { fontiPasti, minimoDaFile, quotaDaFile, regolaPriorita, servonoSpuntiWeb, èPriorita } from "./priorita";
import { ideeDalWeb, paroleDaCercare } from "./idee-web";
import { analizzaPiano } from "./bilancio";
import { regolaPianiEsempio } from "./piani-esempio";
import { richiestaSchema } from "./schema";
import { costruisciCorpo, DATI_INIZIALI } from "./famiglia";

const pasto = (tipo: string, nome: string, ing: string[]) => ({ tipo, nome, ingredienti: ing.map((n) => ({ nome: n, grammi: 100 })), kcal: 600, proteine: 30, carboidrati: 70, grassi: 20, minuti: 10, costoEuro: 2 });
const piano = (pasti: ReturnType<typeof pasto>[]) => ({ giorni: [{ nome: "Lunedì", pasti }] });

describe("priorità delle fonti", () => {
  it("riconosce solo valori validi; chi sbaglia resta su IA", () => {
    expect(èPriorita("miei")).toBe(true);
    expect(èPriorita("altro")).toBe(false);
    expect(costruisciCorpo({ ...DATI_INIZIALI, priorita: "boh" } as never).priorita).toBe("ia");
    expect(costruisciCorpo({ ...DATI_INIZIALI, priorita: "miei" }).priorita).toBe("miei");
    expect(richiestaSchema.shape.priorita.parse(undefined)).toBe("ia");
  });
  it("la quota dai file cresce con «miei» e non supera i piatti diversi disponibili", () => {
    expect(quotaDaFile("miei")).toBeGreaterThan(quotaDaFile("ia"));
    expect(quotaDaFile("ia")).toBeGreaterThan(quotaDaFile("web"));
    expect(minimoDaFile(21, 100, "miei")).toBe(17);
    expect(minimoDaFile(21, 5, "miei")).toBe(5); // solo 5 piatti diversi: non si può chiedere di più
    expect(minimoDaFile(21, 100, "ia")).toBe(7);
  });
  it("il web serve con «web» sempre, con «miei» solo se i dati non bastano, con «ia» mai", () => {
    expect(servonoSpuntiWeb("web", 21, 100, 100)).toBe(true);
    expect(servonoSpuntiWeb("ia", 21, 0, 0)).toBe(false);
    expect(servonoSpuntiWeb("miei", 21, 30, 40)).toBe(false);
    expect(servonoSpuntiWeb("miei", 21, 10, 40)).toBe(true);
    expect(servonoSpuntiWeb("miei", 21, 30, 5)).toBe(true);
  });
  it("il testo per l'IA segue l'ordine delle fonti", () => {
    const m = regolaPriorita("miei", { haDati: true, ideeWeb: ["Pasta e ceci (pasta, ceci)"] });
    expect(m).toContain("1) dati dell'utente, 2) ricette dal web, 3) tua invenzione");
    expect(m).toContain("RICETTE DAL WEB");
    expect(regolaPriorita("web", { haDati: true })).toContain("1) ricette dal web");
    expect(regolaPriorita("ia", { haDati: true })).toBe("");
    expect(regolaPriorita("miei", { haDati: false })).toContain("non ha ancora caricato dati");
    const piatti = [{ id: "1", nome: "a", testo: "t", piatti: [{ pasto: "pranzo", nome: "Pasta e ceci", ingredienti: ["pasta", "ceci"] }] }];
    expect(regolaPianiEsempio(piatti, "miei")).toContain("almeno l'80%");
    expect(regolaPianiEsempio(piatti, "ia")).toContain("almeno un terzo");
  });
  it("dice da dove vengono i pasti", () => {
    const p = piano([pasto("colazione", "Yogurt", ["yogurt"]), pasto("pranzo", "Pasta e ceci", ["pasta", "ceci"]), pasto("cena", "Branzino", ["branzino", "olio"])]);
    const f = fontiPasti(p, ["Lunedì colazione"], ["pasta", "ceci"]);
    expect(f).toEqual({ totale: 3, file: 1, archivio: 1, altro: 1 });
  });
  it("con «miei» l'avviso scatta se il piano ignora i piatti dell'utente (ma mai oltre i piatti disponibili)", () => {
    const base = richiestaSchema.parse({
      profilo: { sesso: "uomo", eta: 40, pesoKg: 80, altezzaCm: 180, attivita: "moderata", obiettivo: "mantenere" }, alimentazione: "mediterranea", kcalManuali: 1800, giorni: 1, priorita: "miei",
      pianiEsempio: [{ nome: "dieta", testo: "x", piatti: [{ pasto: "colazione", nome: "Yogurt e noci", ingredienti: ["yogurt", "noci"] }, { pasto: "pranzo", nome: "Pasta e ceci", ingredienti: ["pasta", "ceci"] }, { pasto: "cena", nome: "Zuppa di lenticchie", ingredienti: ["lenticchie", "carote"] }] }],
    });
    const ob = { kcal: 1800, proteineG: 90, carboidratiG: 220, grassiG: 60 };
    const ignora = piano([pasto("colazione", "Pane e marmellata", ["pane", "marmellata"]), pasto("pranzo", "Riso e pollo", ["riso", "pollo"]), pasto("cena", "Branzino", ["branzino", "patate"])]);
    const a = analizzaPiano(ignora as never, base, ob).find((x) => x.testo.startsWith("Dai tuoi file"));
    expect(a?.gravita).toBe("attenzione");
    const usa = piano([pasto("colazione", "Yogurt e noci", ["yogurt", "noci"]), pasto("pranzo", "Pasta e ceci", ["pasta", "ceci"]), pasto("cena", "Zuppa di lenticchie", ["lenticchie", "carote"])]);
    expect(analizzaPiano(usa as never, base, ob).find((x) => x.testo.startsWith("Dai tuoi file"))?.gravita).toBe("info");
    expect(analizzaPiano(usa as never, base, ob).some((x) => x.testo.startsWith("Fonti dei pasti"))).toBe(true);
  });
});

describe("ricette dal web", () => {
  const meals = { meals: [{ idMeal: "1", strMeal: "Chicken Soup", strIngredient1: "Chicken", strMeasure1: "200g", strIngredient2: "Carrot", strMeasure2: "2" }] };
  it("sceglie parole sensate: prima i cibi dell'utente che si sanno tradurre, poi quelle generiche", () => {
    const p = paroleDaCercare(["pollo", "ceci", "xyz"], 4, () => 0.5);
    expect(p).toContain("chicken");
    expect(p).toHaveLength(4);
    expect(paroleDaCercare([], 3)).toHaveLength(3);
  });
  it("restituisce idee senza doppioni e sopporta un sito che non risponde", async () => {
    const idee = await ideeDalWeb(["pollo"], async () => meals);
    expect(idee[0]).toBe("Chicken Soup (Chicken, Carrot)");
    expect(idee.length).toBe(1);
    expect(await ideeDalWeb(["pollo"], async () => { throw new Error("no"); })).toEqual([]);
  });
});

describe("API piano con priorità", () => {
  const profilo = { sesso: "uomo", eta: 40, pesoKg: 80, altezzaCm: 180, attivita: "moderata", obiettivo: "mantenere" };
  const GIORNI = ["Lunedì", "Martedì", "Mercoledì", "Giovedì", "Venerdì", "Sabato", "Domenica"];
  const p = { giorni: GIORNI.map((nome) => ({ nome, pasti: [pasto("colazione", "A" + nome, ["avena"]), pasto("pranzo", "B" + nome, ["riso"]), pasto("cena", "C" + nome, ["mela"])] })) };
  const chiama = (corpo: object) => POST(new Request("http://x/api/piano", { method: "POST", headers: { "content-type": "application/json", "x-chiave-ia": "sk-x" }, body: JSON.stringify(corpo) }));
  beforeEach(() => {
    azzeraLimiti(); crea.mockReset(); scarica.mockReset();
    crea.mockResolvedValue({ content: [{ type: "text", text: JSON.stringify(p) }], stop_reason: "end_turn", usage: { input_tokens: 10, output_tokens: 10 } });
  });
  it("«web»: il server cerca le ricette e le dà all'IA (il browser non può mandarne)", async () => {
    scarica.mockResolvedValue({ meals: [{ idMeal: "7", strMeal: "Lentil Soup", strIngredient1: "Lentils" }] });
    const res = await chiama({ profilo, alimentazione: "mediterranea", kcalManuali: 2760, priorita: "web", ideeWeb: ["Inventata dal browser"] });
    expect(res.status).toBe(200);
    const prompt = JSON.stringify(crea.mock.calls[0][0].messages);
    expect(prompt).toContain("Lentil Soup");
    expect(prompt).not.toContain("Inventata dal browser");
    expect(prompt).toContain("1) ricette dal web");
  });
  it("«web» con il sito che non risponde: il piano si fa lo stesso e c'è un avviso", async () => {
    scarica.mockRejectedValue(new Error("giù"));
    const d = await (await chiama({ profilo, alimentazione: "mediterranea", kcalManuali: 2760, priorita: "web" })).json();
    expect(d.piano.giorni).toHaveLength(7);
    expect(d.avvisi.some((a: { testo: string }) => a.testo.includes("Il web non ha risposto"))).toBe(true);
  });
  it("«ia»: nessuna chiamata al web", async () => {
    const res = await chiama({ profilo, alimentazione: "mediterranea", kcalManuali: 2760 });
    expect(res.status).toBe(200);
    expect(scarica).not.toHaveBeenCalled();
  });
});
