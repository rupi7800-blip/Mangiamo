import { describe, expect, it } from "vitest";
import { frequenzeRispettate, giorniAttesi, giorniDistribuiti, giornoHa, rispettaFrequenze, type Frequenza } from "./frequenze";
import { GIORNI_SETTIMANA, pianoSchema, type Piano } from "./schema";

type Ing = { nome: string; categoria?: string };
const NOMI = GIORNI_SETTIMANA;
const pasto = (tipo: string, nome: string, ing: Ing[]) => ({
  tipo, nome, ingredienti: ing.map((i) => ({ grammi: 100, ...i })), kcal: 700, proteine: 30, carboidrati: 80, grassi: 20, minuti: 20, costoEuro: 3, procedimento: "",
});
const PESCE: Ing = { nome: "branzino", categoria: "pesce" }, LEGUMI: Ing = { nome: "ceci", categoria: "legumi" };
const CARNE: Ing = { nome: "pollo", categoria: "carne" }, RISO: Ing = { nome: "riso", categoria: "cereali" }, UOVA: Ing = { nome: "uova", categoria: "uova" };
/** Piano con colazione, pranzo e cena; `cene` e `pranzi` dicono cosa c'è in ogni giorno. */
const piano = (cene: Ing[][], pranzi: Ing[][] = cene.map(() => [RISO])): Piano => ({
  giorni: cene.map((c, i) => ({ nome: NOMI[i], pasti: [pasto("colazione", `c${i}`, [{ nome: "yogurt", categoria: "latticini" }]), pasto("pranzo", `p${i}`, pranzi[i]), pasto("cena", `d${i}`, c)] })),
});
const giorniCon = (p: Piano, c: string) => p.giorni.flatMap((g, i) => (giornoHa(g, c) ? [i] : []));
const f = (alimento: string, volteSettimana: number): Frequenza => ({ alimento, volteSettimana });
const sette = (fn: (i: number) => Ing) => Array.from({ length: 7 }, (_, i) => [fn(i)]);

describe("giorni attesi e distribuiti", () => {
  it("attesi: proporzionali, mai più dei giorni, mai negativi", () => {
    expect([giorniAttesi(3, 7), giorniAttesi(3, 3), giorniAttesi(0, 7), giorniAttesi(10, 7), giorniAttesi(21, 2), giorniAttesi(-2, 7)]).toEqual([3, 1, 0, 7, 2, 0]);
  });
  it("distribuiti: ben spaziati, senza ripetizioni", () => {
    expect(giorniDistribuiti(3, 7)).toEqual([1, 3, 5]);
    expect(giorniDistribuiti(1, 7)).toEqual([3]);
    expect(giorniDistribuiti(7, 7)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(giorniDistribuiti(2, 7)).toEqual([1, 5]);
    expect(giorniDistribuiti(0, 7)).toEqual([]);
    expect(giorniDistribuiti(5, 3)).toEqual([0, 1, 2]);
    for (let n = 1; n <= 7; n++) for (let k = 0; k <= n; k++) {
      const g = giorniDistribuiti(k, n);
      expect(g).toHaveLength(k); expect(new Set(g).size).toBe(k);
      g.forEach((d) => { expect(d).toBeGreaterThanOrEqual(0); expect(d).toBeLessThan(n); });
    }
  });
});

describe("rispettare le frequenze obbligatorie", () => {
  it("se sono già rispettate non cambia niente (stesso oggetto)", () => {
    const p = piano(sette((i) => (i % 2 ? PESCE : RISO))); // pesce in 3 giorni
    const r = rispettaFrequenze(p, [f("pesce", 3)], 7);
    expect(r.modificato).toBe(false); expect(r.rispettato).toBe(true); expect(r.note).toEqual([]);
    expect(r.piano).toBe(p);
  });
  it("troppi giorni con l'alimento: ne restano esattamente quelli richiesti, senza inventare pasti", () => {
    const p = piano(sette((i) => (i < 6 ? PESCE : RISO)));                // pesce in 6 giorni, ne servono 3
    const r = rispettaFrequenze(p, [f("pesce", 3)], 7);
    expect(r.rispettato).toBe(true);
    expect(giorniCon(r.piano, "pesce")).toHaveLength(3);
    expect(frequenzeRispettate(r.piano, [f("pesce", 3)], 7)).toBe(true);
    expect(r.note[0]).toMatch(/^Obbligo rispettato: «pesce» compare in esattamente 3 giorni \(/);
    // ogni pasto del risultato esisteva già nel piano originale (solo spostato o ripetuto)
    const prima = new Set(p.giorni.flatMap((g) => g.pasti.map((m) => JSON.stringify(m))));
    for (const g of r.piano.giorni) for (const m of g.pasti) expect(prima.has(JSON.stringify(m))).toBe(true);
  });
  it("troppo pochi giorni: i pasti con l'alimento vengono spostati nei giorni che ne hanno bisogno", () => {
    const p = piano(sette((i) => (i < 3 ? PESCE : RISO)));                // pesce in 3 giorni ma sono quelli sbagliati? sono 3: serve rispettare 5
    const r = rispettaFrequenze(p, [f("pesce", 5)], 7);
    expect(r.rispettato).toBe(true);
    expect(giorniCon(r.piano, "pesce")).toHaveLength(5);
  });
  it("giorni diversi da quelli richiesti ma stesso numero: già rispettato, non si tocca", () => {
    const p = piano(sette((i) => ([0, 1, 2].includes(i) ? PESCE : RISO)));
    expect(rispettaFrequenze(p, [f("pesce", 3)], 7).modificato).toBe(false);
  });
  it("alimento mai presente ma obbligatorio: viene aggiunto (rimedio finale) nei giorni giusti", () => {
    const p = piano(sette(() => RISO));
    const r = rispettaFrequenze(p, [f("pesce", 2)], 7);
    expect(r.rispettato).toBe(true);
    expect(giorniCon(r.piano, "pesce")).toEqual(giorniDistribuiti(2, 7));
    const aggiunto = r.piano.giorni[1].pasti.find((m) => m.ingredienti.some((i) => i.nome === "pesce"));
    expect(aggiunto?.tipo).toBe("cena");                                  // di preferenza a cena
    expect(aggiunto?.ingredienti.at(-1)).toEqual({ nome: "pesce", grammi: 100, categoria: "pesce" });
  });
  it("«mai» obbligatorio (0 volte): l'alimento sparisce da tutto il piano", () => {
    const p = piano(sette((i) => (i % 2 ? PESCE : LEGUMI)), sette((i) => (i % 3 ? RISO : PESCE)));
    const r = rispettaFrequenze(p, [f("pesce", 0)], 7);
    expect(r.rispettato).toBe(true);
    expect(giorniCon(r.piano, "pesce")).toEqual([]);
    expect(r.note[0]).toBe("Obbligo rispettato: «pesce» non compare in nessun giorno.");
  });
  it("quando deve intervenire a mano su un ingrediente, lo dice con il nome del pasto", () => {
    const aggiunto = rispettaFrequenze(piano(sette(() => RISO)), [f("pesce", 1)], 7);
    expect(aggiunto.note.some((n) => /ho aggiunto «pesce 100 g» a «d3» \(Giovedì, cena\)/.test(n))).toBe(true);
    const tolto = rispettaFrequenze(piano(sette(() => PESCE), sette(() => PESCE)), [f("pesce", 0)], 7);
    expect(tolto.note.some((n) => /ho tolto l'ingrediente da «.*» \(Lunedì, /.test(n))).toBe(true);
    // quando basta riorganizzare i pasti già presenti, nessuna di queste note
    const riordinato = rispettaFrequenze(piano(sette((i) => (i < 6 ? PESCE : RISO))), [f("pesce", 3)], 7);
    expect(riordinato.note.every((n) => !/ho (aggiunto|tolto)/.test(n))).toBe(true);
  });
  it("quando toglie o aggiunge un ingrediente a mano, il nome del piatto lo dice", () => {
    const aggiunto = rispettaFrequenze(piano(sette(() => RISO)), [f("pesce", 1)], 7);
    expect(aggiunto.piano.giorni[3].pasti.find((m) => m.tipo === "cena")?.nome).toBe("d3 (con pesce)");
    const tolto = rispettaFrequenze(piano(sette(() => PESCE), sette(() => PESCE)), [f("pesce", 0)], 7);
    const nomi = tolto.piano.giorni.flatMap((g) => g.pasti.map((m) => m.nome));
    expect(nomi.some((n) => n.endsWith("(senza pesce)"))).toBe(true);
    expect(nomi.every((n) => n.length <= 200)).toBe(true);
    // un nome già lunghissimo non supera il limite dello schema
    const lungo = piano(sette(() => RISO)); lungo.giorni[3].pasti[2].nome = "x".repeat(200);
    expect(pianoSchema.safeParse(rispettaFrequenze(lungo, [f("pesce", 1)], 7).piano).success).toBe(true);
  });
  it("«mai» quando l'unico ingrediente del pasto è quello vietato: il pasto non resta vuoto", () => {
    const p = piano(sette(() => PESCE), sette(() => PESCE));
    const r = rispettaFrequenze(p, [f("pesce", 0)], 7);
    expect(r.rispettato).toBe(true);
    for (const g of r.piano.giorni) for (const m of g.pasti) expect(m.ingredienti.length).toBeGreaterThan(0);
  });
  it("più frequenze insieme (alimenti diversi)", () => {
    const p = piano(sette((i) => (i % 2 ? PESCE : LEGUMI)));              // pesce in 3, legumi in 4
    const r = rispettaFrequenze(p, [f("pesce", 5), f("legumi", 2), f("uova", 1)], 7);
    expect(r.rispettato).toBe(true);
    expect([giorniCon(r.piano, "pesce").length, giorniCon(r.piano, "legumi").length, giorniCon(r.piano, "uova").length]).toEqual([5, 2, 1]);
  });
  it("piano più corto di 7 giorni: l'atteso si adatta", () => {
    const p = piano(sette(() => PESCE).slice(0, 3));
    const r = rispettaFrequenze(p, [f("pesce", 3)], 3);                   // 3 volte su 7 in 3 giorni = 1 giorno
    expect(r.rispettato).toBe(true);
    expect(giorniCon(r.piano, "pesce")).toHaveLength(1);
  });
  it("la richiesta di più giorni di quelli disponibili si limita ai giorni del piano", () => {
    const p = piano(sette(() => RISO));
    const r = rispettaFrequenze(p, [f("pesce", 10)], 7);
    expect(r.rispettato).toBe(true);
    expect(giorniCon(r.piano, "pesce")).toHaveLength(7);
  });
  it("trova l'alimento anche dalla categoria (pesce → branzino) e ignora maiuscole e spazi", () => {
    const p = piano(sette((i) => (i < 5 ? PESCE : RISO)));
    expect(rispettaFrequenze(p, [f("  PESCE ", 2)], 7).rispettato).toBe(true);
    expect(frequenzeRispettate(rispettaFrequenze(p, [f("  PESCE ", 2)], 7).piano, [f("pesce", 2)], 7)).toBe(true);
  });
  it("non modifica il piano originale e il risultato è un piano valido", () => {
    const p = piano(sette((i) => (i < 6 ? PESCE : RISO)));
    const copia = JSON.stringify(p);
    const r = rispettaFrequenze(p, [f("pesce", 2), f("ceci", 3)], 7);
    expect(JSON.stringify(p)).toBe(copia);
    expect(pianoSchema.safeParse(r.piano).success).toBe(true);
  });
  it("conserva giorni, numero e tipo dei pasti di ogni giorno", () => {
    const p = piano(sette((i) => (i < 6 ? PESCE : RISO)));
    const r = rispettaFrequenze(p, [f("pesce", 2)], 7);
    expect(r.piano.giorni.map((g) => g.nome)).toEqual(p.giorni.map((g) => g.nome));
    expect(r.piano.giorni.map((g) => g.pasti.map((m) => m.tipo))).toEqual(p.giorni.map((g) => g.pasti.map((m) => m.tipo)));
  });
  it("obblighi in conflitto: non finge, dice che non è rispettato", () => {
    // lo stesso alimento in 3 giorni e in nessun giorno: impossibile
    const p = piano(sette((i) => (i < 3 ? PESCE : RISO)));
    const r = rispettaFrequenze(p, [f("pesce", 3), f("pesce", 0)], 7);
    expect(r.rispettato).toBe(false);
    expect(frequenzeRispettate(r.piano, [f("pesce", 3), f("pesce", 0)], 7)).toBe(false);
  });
  it("«pesce» in 3 giorni e «branzino» mai non è un conflitto: basta un pesce generico", () => {
    const p = piano(sette((i) => (i < 3 ? PESCE : RISO)));
    const fr = [f("pesce", 3), f("branzino", 0)];
    const r = rispettaFrequenze(p, fr, 7);
    expect(r.rispettato).toBe(true);
    expect(giorniCon(r.piano, "branzino")).toEqual([]);
    expect(giorniCon(r.piano, "pesce")).toHaveLength(3);
  });
  it("alimento senza nome: ignorato", () => {
    const p = piano(sette(() => RISO));
    expect(rispettaFrequenze(p, [f("   ", 3)], 7).modificato).toBe(false);
  });
});

describe("garanzia su molti piani casuali", () => {
  // generatore deterministico (nessun caso diverso da una volta all'altra)
  const rnd = (seme: number) => () => { seme = (seme * 1664525 + 1013904223) % 4294967296; return seme / 4294967296; };
  const INGREDIENTI: Ing[] = [PESCE, LEGUMI, CARNE, RISO, UOVA, { nome: "tofu", categoria: "legumi" }, { nome: "salmone", categoria: "pesce" }, { nome: "verdure" }];
  const ALIMENTI = ["pesce", "legumi", "carne", "uova", "riso"];
  it("700 piani e frequenze casuali: l'obbligo è sempre rispettato (una frequenza, o più su alimenti diversi)", () => {
    const r = rnd(12345);
    const scegli = <T,>(a: T[]) => a[Math.floor(r() * a.length)];
    for (let caso = 0; caso < 700; caso++) {
      const giorni = 1 + Math.floor(r() * 7), tipi = ["colazione", "spuntino", "pranzo", "merenda", "cena"].filter(() => r() < 0.7);
      if (!tipi.length) tipi.push("pranzo");
      const p: Piano = { giorni: Array.from({ length: giorni }, (_, d) => ({ nome: NOMI[d], pasti: tipi.map((t, m) => pasto(t, `g${d}m${m}`, [scegli(INGREDIENTI), ...(r() < 0.4 ? [scegli(INGREDIENTI)] : [])])) })) };
      const n = 1 + Math.floor(r() * 3);
      const freq = [...ALIMENTI].sort(() => r() - 0.5).slice(0, n).map((a) => f(a, Math.floor(r() * 9)));
      const copia = JSON.stringify(p);
      const ris = rispettaFrequenze(p, freq, giorni);
      expect(JSON.stringify(p)).toBe(copia);                              // mai modifica l'originale
      // "carne"/"riso" sono categorie diverse da "pesce" e "legumi": nessun conflitto possibile, quindi sempre garantito
      expect(ris.rispettato, `caso ${caso}: ${JSON.stringify(freq)}`).toBe(true);
      expect(frequenzeRispettate(ris.piano, freq, giorni)).toBe(true);
      expect(ris.piano.giorni.map((g) => g.pasti.map((m) => m.tipo))).toEqual(p.giorni.map((g) => g.pasti.map((m) => m.tipo)));
      ris.piano.giorni.forEach((g) => g.pasti.forEach((m) => expect(m.ingredienti.length).toBeGreaterThan(0)));
    }
  });
});
