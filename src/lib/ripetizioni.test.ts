import { describe, expect, it } from "vitest";
import { alimentiRipetuti, valutaQualita } from "./qualita";
import { separaRipetizioni } from "./ripetizioni";
import { rispettaFrequenze } from "./frequenze";
import { GIORNI_SETTIMANA, type Piano } from "./schema";

type Ing = { nome: string; categoria?: string };
const pasto = (tipo: string, nome: string, ing: Ing[], extra: { manuale?: boolean } = {}): Piano["giorni"][0]["pasti"][0] => ({
  tipo, nome, ingredienti: [...ing, { nome: "olio extravergine", categoria: "olio" }].map((i) => ({ grammi: 100, ...i })), kcal: 600, proteine: 30, carboidrati: 70, grassi: 20, minuti: 20, costoEuro: 3, procedimento: "", ...extra,
});
const POLLO: Ing = { nome: "pollo", categoria: "carne" }, TACCHINO: Ing = { nome: "tacchino", categoria: "carne" }, RISO: Ing = { nome: "riso", categoria: "cereali" }, ZUCCHINE: Ing = { nome: "zucchine", categoria: "verdura" };
const YOGURT: Ing = { nome: "yogurt greco", categoria: "latticini" };
const pollo = (tipo: string) => pasto(tipo, `Pollo con riso e zucchine (${tipo})`, [POLLO, RISO, ZUCCHINE]);
const tacchino = (tipo: string) => pasto(tipo, `Tacchino con riso e zucchine (${tipo})`, [TACCHINO, RISO, ZUCCHINE]);
const giornoDi = (nome: string, pasti: Piano["giorni"][0]["pasti"]) => ({ nome, pasti });

describe("alimenti uguali nello stesso giorno", () => {
  it("rileva il pollo a pranzo e a cena, e ignora olio e altri condimenti", () => {
    const g = giornoDi("Lunedì", [pasto("colazione", "Yogurt", [YOGURT]), pollo("pranzo"), pollo("cena")]);
    const rip = alimentiRipetuti(g);
    expect(rip.find((x) => x.alimento === "pollo")).toMatchObject({ pasti: ["pranzo", "cena"], proteico: true });
    expect(rip.some((x) => x.alimento.startsWith("olio"))).toBe(false);
    expect(rip.find((x) => x.alimento === "riso")?.proteico).toBe(false);
  });
  it("«peperoni» non è scambiato per «pepe» e «uovo» è lo stesso di «uova»", () => {
    const g = giornoDi("Lunedì", [pasto("colazione", "Uova", [{ nome: "uovo", categoria: "uova" }]), pasto("pranzo", "Frittata", [{ nome: "uova", categoria: "uova" }, { nome: "peperoni", categoria: "verdura" }]), pasto("cena", "Peperoni ripieni", [{ nome: "peperoni", categoria: "verdura" }])]);
    const nomi = alimentiRipetuti(g).map((x) => x.alimento).sort();
    expect(nomi).toEqual(["peperoni", "uova"]);
  });
  it("i pasti scritti dall'utente non contano", () => {
    const g = giornoDi("Lunedì", [pollo("pranzo"), { ...pollo("cena"), manuale: true }]);
    expect(alimentiRipetuti(g)).toEqual([]);
  });
  it("nel controllo del piano: attenzione se è un alimento proteico, solo info per gli altri", () => {
    const piano: Piano = { giorni: [giornoDi("Lunedì", [pollo("pranzo"), pollo("cena")])] };
    const r = valutaQualita(piano, { alimentazione: "mediterranea", kcalGiorno: 1200 });
    expect(r.find((x) => x.testo.includes("«pollo» compare in più pasti dello stesso giorno"))?.gravita).toBe("attenzione");
    expect(r.find((x) => x.testo.startsWith("Alimenti ripetuti nello stesso giorno"))?.gravita).toBe("info");
  });
});

describe("separaRipetizioni", () => {
  const settimana = (fn: (i: number) => Piano["giorni"][0]["pasti"]): Piano => ({ giorni: GIORNI_SETTIMANA.slice(0, 7).map((nome, i) => giornoDi(nome, fn(i))) });
  it("sostituisce uno dei due piatti con un piatto intero di un altro giorno che non ripete nulla", () => {
    const p = settimana((i) => (i === 0 ? [pollo("pranzo"), pollo("cena")] : [pollo("pranzo"), tacchino("cena")]));
    const r = separaRipetizioni(p);
    expect(r.modificato).toBe(true);
    expect(alimentiRipetuti(r.piano.giorni[0]).filter((x) => x.proteico)).toEqual([]);
    const ammessi = new Set(p.giorni.flatMap((g) => g.pasti.map((m) => m.nome)));
    for (const g of r.piano.giorni) for (const m of g.pasti) expect(ammessi.has(m.nome)).toBe(true);
  });
  it("nel limite del possibile: senza un piatto adatto, non cambia niente", () => {
    const p = settimana(() => [pollo("pranzo"), pollo("cena")]);
    const r = separaRipetizioni(p);
    expect(r.modificato).toBe(false);
    expect(r.piano).toBe(p);
  });
  it("usa i piatti dell'archivio quando ci sono", () => {
    const p = settimana(() => [pollo("pranzo"), pollo("cena")]);
    const r = separaRipetizioni(p, [], 7, { candidati: (tipo) => (tipo === "cena" ? [tacchino("cena")] : []) });
    expect(r.modificato).toBe(true);
    for (const g of r.piano.giorni) expect(alimentiRipetuti(g).filter((x) => x.proteico)).toEqual([]);
  });
  it("non rompe gli obblighi: non cambia il piatto che porta l'alimento obbligatorio, cambia l'altro", () => {
    const FAGIOLINI: Ing = { nome: "fagiolini", categoria: "verdura" };
    const cenaPollo = pasto("cena", "Pollo con fagiolini", [POLLO, FAGIOLINI]);
    const p = settimana(() => [pollo("pranzo"), cenaPollo]);
    const fr = [{ alimento: "fagiolini", volteSettimana: 7 }];
    const r = separaRipetizioni(p, fr, 7, { candidati: (tipo) => [tacchino(tipo)] });
    expect(r.modificato).toBe(true);
    for (const g of r.piano.giorni) {
      expect(g.pasti[1].nome).toBe("Pollo con fagiolini");                 // la cena con l'alimento obbligatorio resta
      expect(g.pasti[0].nome).toContain("Tacchino");                       // si cambia il pranzo
      expect(alimentiRipetuti(g).filter((x) => x.proteico)).toEqual([]);
    }
    expect(rispettaFrequenze(r.piano, fr, 7).rispettato).toBe(true);
  });
  it("la scelta dei piatti per gli obblighi evita di ripetere alimenti nello stesso giorno", () => {
    const p = settimana(() => [pasto("colazione", "Yogurt", [YOGURT]), pasto("pranzo", "Riso e zucchine", [RISO, ZUCCHINE]), pasto("cena", "Pasta e zucchine", [{ nome: "pasta", categoria: "cereali" }, ZUCCHINE])]);
    const cand = (tipo: string, alimento: string) => (alimento === "pollo" ? [pollo(tipo), pasto(tipo, `Pollo con patate e fagiolini (${tipo})`, [POLLO, { nome: "patate", categoria: "tuberi" }, { nome: "fagiolini", categoria: "verdura" }])] : []);
    const e = rispettaFrequenze(p, [{ alimento: "pollo", volteSettimana: 7 }], 7, { candidati: cand });
    expect(e.rispettato).toBe(true);
    for (const g of e.piano.giorni) expect(alimentiRipetuti(g).filter((x) => x.proteico)).toEqual([]);
  });
});
