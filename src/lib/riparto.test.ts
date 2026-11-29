import { describe, expect, it } from "vitest";
import { inTesto, normalizzaRiparto, ripartoPredefinito, ripartoValido, sommaRiparto } from "./riparto";
import { kcalPerPasto } from "./nutrition";
import { GIORNI_SETTIMANA, richiestaSchema } from "./schema";
import { costruisciRichiesta } from "./ia";
import { analizzaPiano } from "./bilancio";
import { costruisciCorpo, DATI_INIZIALI, leggiFamiglia, nuovoMembro } from "./famiglia";

const profilo = { sesso: "uomo", eta: 40, pesoKg: 80, altezzaCm: 180, attivita: "moderata", obiettivo: "mantenere" } as const;
const cinque = ["colazione", "spuntino", "pranzo", "merenda", "cena"];
const somma = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0);

describe("distribuzione delle calorie scelta dall'utente", () => {
  it("i valori di partenza sommano sempre a 100, per qualunque combinazione di pasti", () => {
    for (let mask = 1; mask < 32; mask++) {
      const tipi = cinque.filter((_, i) => mask & (1 << i));
      expect(somma(ripartoPredefinito(tipi))).toBe(100);
    }
    expect(ripartoPredefinito(["pranzo"])).toEqual({ pranzo: 100 });
    expect(ripartoPredefinito(cinque).spuntino).toBeLessThan(ripartoPredefinito(cinque).pranzo);
  });
  it("«Porta a 100» mantiene le proporzioni con numeri interi", () => {
    expect(normalizzaRiparto({ a: 30, b: 30, c: 30 })).toEqual({ a: 34, b: 33, c: 33 });
    expect(somma(normalizzaRiparto({ a: 20, b: 20, c: 20, d: 20, e: 21 }))).toBe(100);
    expect(normalizzaRiparto({ a: 50, b: 25 })).toEqual({ a: 67, b: 33 });
    expect(normalizzaRiparto({})).toEqual({});
    expect(normalizzaRiparto({ a: 0, b: 0 })).toEqual({});
  });
  it("accetta solo percentuali complete e valide", () => {
    const t = ["colazione", "pranzo", "cena"];
    expect(ripartoValido({ colazione: "25", pranzo: "40", cena: "35" }, t)).toEqual({ colazione: 25, pranzo: 40, cena: 35 });
    expect(ripartoValido({ colazione: "25,4", pranzo: "40", cena: "35" }, t)?.colazione).toBe(25);
    for (const r of [{}, { colazione: "25", pranzo: "40" }, { colazione: "", pranzo: "40", cena: "35" },
      { colazione: "0", pranzo: "50", cena: "50" }, { colazione: "91", pranzo: "5", cena: "4" },
      { colazione: "abc", pranzo: "50", cena: "50" }, { colazione: "-5", pranzo: "50", cena: "55" }] as Record<string, string>[])
      expect(ripartoValido(r, t)).toBeUndefined();
    expect(ripartoValido(undefined, t)).toBeUndefined();
    expect(ripartoValido({ colazione: "50" }, [])).toBeUndefined();
  });
  it("la somma mostrata nel modulo", () => {
    expect(sommaRiparto({ a: "30", b: "40" }, ["a", "b"])).toBe(70);
    expect(sommaRiparto({ a: "30", b: "x" }, ["a", "b"])).toBe(30);
    expect(sommaRiparto(undefined, ["a"])).toBe(0);
  });

  it("le calorie per pasto seguono la distribuzione scelta e sommano al totale", () => {
    const t = ["colazione", "pranzo", "cena"];
    const k = kcalPerPasto(2000, t, { colazione: 20, pranzo: 50, cena: 30 });
    expect(k).toEqual({ colazione: 400, pranzo: 1000, cena: 600 });
    expect(kcalPerPasto(2000, t, { colazione: 1, pranzo: 1, cena: 2 })).toEqual({ colazione: 500, pranzo: 500, cena: 1000 }); // anche se non sommano a 100
    expect(kcalPerPasto(2000, t, { colazione: 20, pranzo: 50 })).toEqual(kcalPerPasto(2000, t)); // incompleta: valori di partenza
  });
});

describe("la distribuzione nella richiesta", () => {
  const base = { profilo, alimentazione: "mediterranea", pastiPerGiorno: ["colazione", "pranzo", "cena"] };
  const obiettivo = { kcal: 2000, proteineG: 100, carboidratiG: 250, grassiG: 70 };

  it("è facoltativa e deve riguardare esattamente i pasti scelti", () => {
    expect(richiestaSchema.safeParse(base).success).toBe(true);
    expect(richiestaSchema.safeParse({ ...base, ripartoPasti: { colazione: 20, pranzo: 50, cena: 30 } }).success).toBe(true);
    for (const ripartoPasti of [{ colazione: 20, pranzo: 80 }, { colazione: 20, pranzo: 30, cena: 30, merenda: 20 },
      { colazione: 20, pranzo: 50, spuntino: 30 }, { colazione: 0, pranzo: 50, cena: 50 }, { colazione: 20, pranzo: 91, cena: 9 }, { colazione: 20.5, pranzo: 50, cena: 29.5 }])
      expect(richiestaSchema.safeParse({ ...base, ripartoPasti }).success).toBe(false);
  });
  it("il modulo la manda solo se completa e valida, con i pasti nell'ordine della giornata", () => {
    const d = { ...DATI_INIZIALI, pasti: ["cena", "pranzo", "colazione"] };
    expect(costruisciCorpo(d).ripartoPasti).toBeUndefined();
    expect(costruisciCorpo({ ...d, riparto: { colazione: "20", pranzo: "50", cena: "30" } }).ripartoPasti).toEqual({ colazione: 20, pranzo: 50, cena: 30 });
    expect(costruisciCorpo({ ...d, riparto: { colazione: "20", pranzo: "50" } }).ripartoPasti).toBeUndefined();
    expect(richiestaSchema.safeParse(costruisciCorpo({ ...d, riparto: { colazione: "20", pranzo: "50", cena: "30" } })).success).toBe(true);
    // un pasto tolto dopo aver scelto: i valori restano ma non coprono più i pasti scelti
    expect(costruisciCorpo({ ...d, pasti: ["colazione", "pranzo"], riparto: { colazione: "20", pranzo: "50", cena: "30" } }).ripartoPasti).toEqual({ colazione: 20, pranzo: 50 });
  });
  it("il prompt riporta le calorie scelte e chiede di rispettarle", () => {
    const r = richiestaSchema.parse({ ...base, ripartoPasti: { colazione: 20, pranzo: 50, cena: 30 } });
    const t = costruisciRichiesta(r, obiettivo);
    expect(t).toContain("scelte dall'utente");
    expect(t).toContain("colazione circa 400 kcal, pranzo circa 1000 kcal, cena circa 600 kcal");
    expect(costruisciRichiesta(richiestaSchema.parse(base), obiettivo)).not.toContain("scelte dall'utente");
  });

  const piano = (kcalPerTipo: Record<string, number>) => ({
    giorni: GIORNI_SETTIMANA.map((nome) => ({ nome, pasti: Object.entries(kcalPerTipo).map(([tipo, kcal]) => ({
      tipo, nome: "x", ingredienti: [], kcal, proteine: kcal / 20, carboidrati: kcal / 8, grassi: kcal / 30, minuti: 10, costoEuro: 2, procedimento: "" })) })),
  });
  it("il controllo del piano verifica ogni pasto solo se la distribuzione è stata scelta", () => {
    const r = richiestaSchema.parse({ ...base, ripartoPasti: { colazione: 20, pranzo: 50, cena: 30 } });
    const giusto = analizzaPiano(piano({ colazione: 400, pranzo: 1000, cena: 600 }), r, obiettivo);
    expect(giusto.some((a) => a.testo.includes("distribuzione scelta"))).toBe(false);
    const sbagliato = analizzaPiano(piano({ colazione: 700, pranzo: 700, cena: 600 }), r, obiettivo);
    expect(sbagliato.filter((a) => a.testo.includes("distribuzione scelta da te")).map((a) => a.testo)).toEqual([
      'Pasto "colazione": in media 700 kcal, previste circa 400 (distribuzione scelta da te).',
      'Pasto "pranzo": in media 700 kcal, previste circa 1000 (distribuzione scelta da te).',
    ]);
    // senza distribuzione scelta, lo stesso piano non viene contestato per i singoli pasti
    const senza = analizzaPiano(piano({ colazione: 700, pranzo: 700, cena: 600 }), richiestaSchema.parse(base), obiettivo);
    expect(senza.some((a) => a.testo.includes("distribuzione scelta"))).toBe(false);
  });
  it("uno scarto piccolo (entro il 25%) è tollerato", () => {
    const r = richiestaSchema.parse({ ...base, ripartoPasti: { colazione: 20, pranzo: 50, cena: 30 } });
    expect(analizzaPiano(piano({ colazione: 460, pranzo: 900, cena: 640 }), r, obiettivo).some((a) => a.testo.includes("distribuzione scelta"))).toBe(false);
  });
});

describe("la distribuzione viaggia con la persona", () => {
  it("le persone nuove non la condividono", () => {
    const a = nuovoMembro("Anna"), b = nuovoMembro("Luca");
    a.dati.riparto = { colazione: "30" };
    expect(b.dati.riparto).toEqual({});
    expect(DATI_INIZIALI.riparto).toEqual({});
  });
  it("si ritrova dal salvataggio locale; i dati vecchi senza distribuzione restano validi", () => {
    const m = nuovoMembro("Anna"); m.dati.riparto = inTesto({ colazione: 20, pranzo: 50, cena: 30 });
    const vecchio = { ...nuovoMembro("Luca") } as { dati: Record<string, unknown> };
    delete vecchio.dati.riparto;
    const l = leggiFamiglia(JSON.stringify({ membri: [m, vecchio], attivo: m.id }))!;
    expect(l.membri[0].dati.riparto).toEqual({ colazione: "20", pranzo: "50", cena: "30" });
    expect(l.membri[1].dati.riparto).toEqual({});
    expect(costruisciCorpo(l.membri[1].dati).ripartoPasti).toBeUndefined();
  });
});
