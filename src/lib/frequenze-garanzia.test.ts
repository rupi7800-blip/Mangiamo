import { describe, expect, it } from "vitest";
import { descriviObblighi, frequenzeRispettate, giorniAttesi, giorniDistribuiti, giornoHa, giornoRispetta, pastoHa, rispettaFrequenze, scalaAlleCalorie, vincoliPerGiorno, type Frequenza } from "./frequenze";
import { verificaGiorno } from "./giorno";
import { GIORNI_SETTIMANA, pianoSchema, type Piano } from "./schema";

type Ing = { nome: string; categoria?: string; grammi?: number };
const NOMI = GIORNI_SETTIMANA;
const pasto = (tipo: string, nome: string, ing: Ing[], kcal = 620) => ({
  tipo, nome, ingredienti: ing.map((i) => ({ grammi: 100, ...i })), kcal, proteine: 30, carboidrati: 80, grassi: 20, minuti: 20, costoEuro: 3, procedimento: "",
});
const PESCE: Ing = { nome: "branzino", categoria: "pesce" }, LEGUMI: Ing = { nome: "ceci", categoria: "legumi" };
const CARNE: Ing = { nome: "pollo", categoria: "carne" }, RISO: Ing = { nome: "riso", categoria: "cereali" }, UOVA: Ing = { nome: "uova", categoria: "uova" };
/** Piano con colazione, pranzo e cena; ogni cena e ogni pranzo ha un nome diverso, così si vede cosa si muove. */
const piano = (cene: Ing[][], pranzi: Ing[][] = cene.map(() => [RISO])): Piano => ({
  giorni: cene.map((c, i) => ({ nome: NOMI[i], pasti: [pasto("colazione", `c${i}`, [{ nome: "yogurt", categoria: "latticini" }]), pasto("pranzo", `p${i}`, pranzi[i]), pasto("cena", `d${i}`, c)] })),
});
const giorniCon = (p: Piano, c: string) => p.giorni.flatMap((g, i) => (giornoHa(g, c) ? [i] : []));
const f = (alimento: string, volteSettimana: number): Frequenza => ({ alimento, volteSettimana });
const sette = (fn: (i: number) => Ing) => Array.from({ length: 7 }, (_, i) => [fn(i)]);
const piatti = (p: Piano) => p.giorni.flatMap((g) => g.pasti.map((m) => m.nome));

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

describe("rispettare le frequenze senza alterare i piatti", () => {
  it("se sono già rispettate non cambia niente (stesso oggetto)", () => {
    const p = piano(sette((i) => (i % 2 ? PESCE : RISO)));
    const r = rispettaFrequenze(p, [f("pesce", 3)], 7);
    expect(r).toMatchObject({ modificato: false, rispettato: true, note: [], giorniDaRifare: [] });
    expect(r.piano).toBe(p);
  });
  it("troppi giorni con l'alimento: ne restano quelli richiesti, e ogni piatto è uno che c'era già", () => {
    const p = piano(sette((i) => (i < 6 ? PESCE : RISO)));
    const r = rispettaFrequenze(p, [f("pesce", 3)], 7);
    expect(r.rispettato).toBe(true);
    expect(giorniCon(r.piano, "pesce")).toHaveLength(3);
    expect(r.note[0]).toMatch(/^Obbligo rispettato: «pesce» compare in esattamente 3 giorni \(/);
    const prima = new Set(p.giorni.flatMap((g) => g.pasti.map((m) => m.nome)));
    for (const n of piatti(r.piano)) expect(prima.has(n)).toBe(true);
  });
  it("nessun piatto viene mai alterato: ingredienti e nome restano quelli di un piatto originale (porzione a parte)", () => {
    const p = piano(sette((i) => (i < 6 ? PESCE : i === 6 ? CARNE : RISO)), sette((i) => (i % 2 ? LEGUMI : CARNE)));
    const r = rispettaFrequenze(p, [f("pesce", 2), f("carne", 3), f("ceci", 2)], 7);
    const originali = new Map(p.giorni.flatMap((g) => g.pasti.map((m) => [m.nome, m.ingredienti.map((i) => i.nome).join(",")] as const)));
    for (const g of r.piano.giorni) for (const m of g.pasti) expect(originali.get(m.nome)).toBe(m.ingredienti.map((i) => i.nome).join(","));
  });
  it("troppo pochi giorni e nessun altro piatto con l'alimento: non inventa, lo segnala e dice quali giorni rifare", () => {
    const p = piano(sette(() => RISO));
    const r = rispettaFrequenze(p, [f("pesce", 2)], 7);
    expect(r.rispettato).toBe(false);
    expect(giorniCon(r.piano, "pesce")).toEqual([]);                       // il piano non è stato toccato
    expect(r.giorniDaRifare).toEqual([1, 5]);
    expect(r.vincoli[1]).toMatchObject({ includi: ["pesce"], escludi: [], soloPrincipali: true });
    expect(r.vincoli[0]).toMatchObject({ includi: [], escludi: ["pesce"] });
    expect(piatti(r.piano)).toEqual(piatti(p));
  });
  it("sposta il pasto con l'alimento nei giorni che ne hanno bisogno (scambio tra giorni)", () => {
    const p = piano(sette((i) => (i < 3 ? PESCE : RISO)));                // pesce nei giorni 0,1,2; ne servono 5
    const r = rispettaFrequenze(p, [f("pesce", 5)], 7);
    expect(r.rispettato).toBe(true);                                       // un piatto con il pesce si ripete: nessun piatto inventato
    expect(giorniCon(r.piano, "pesce")).toHaveLength(5);
    const prima = new Set(piatti(p));
    for (const n of piatti(r.piano)) expect(prima.has(n)).toBe(true);
    const r3 = rispettaFrequenze(piano(sette((i) => (i < 3 ? PESCE : RISO))), [f("pesce", 3)], 7);
    expect(r3.modificato).toBe(false);
  });
  it("giorno sbagliato, numero giusto: già rispettato, non si tocca", () => {
    const p = piano(sette((i) => ([0, 1, 2].includes(i) ? PESCE : RISO)));
    expect(rispettaFrequenze(p, [f("pesce", 3)], 7).modificato).toBe(false);
  });
  it("«mai» (0 volte): l'alimento sparisce sostituendo i piatti con altri piatti veri", () => {
    const p = piano(sette((i) => (i % 2 ? PESCE : LEGUMI)), sette((i) => (i % 3 ? RISO : PESCE)));
    const r = rispettaFrequenze(p, [f("pesce", 0)], 7);
    expect(r.rispettato).toBe(true);
    expect(giorniCon(r.piano, "pesce")).toEqual([]);
    expect(r.note[0]).toBe("Obbligo rispettato: «pesce» non compare in nessun giorno.");
    const prima = new Set(piatti(p));
    for (const n of piatti(r.piano)) expect(prima.has(n)).toBe(true);
  });
  it("«mai» quando tutti i piatti hanno l'alimento: non si può senza inventare, quindi lo dice", () => {
    const r = rispettaFrequenze(piano(sette(() => PESCE), sette(() => PESCE)), [f("pesce", 0)], 7);
    expect(r.rispettato).toBe(false);
    expect(r.giorniDaRifare.length).toBeGreaterThan(0);
  });
  it("un piatto sostituito mantiene le calorie del posto che occupa (porzione adattata)", () => {
    const p = piano(sette((i) => (i < 6 ? PESCE : RISO)));
    p.giorni[6].pasti[2].kcal = 920; p.giorni[6].pasti[2].proteine = 40; p.giorni[6].pasti[2].carboidrati = 100; p.giorni[6].pasti[2].grassi = 40;
    const r = rispettaFrequenze(p, [f("pesce", 1)], 7);
    for (const g of r.piano.giorni) for (const m of g.pasti) expect(Math.abs(m.kcal - (4 * m.proteine + 4 * m.carboidrati + 9 * m.grassi))).toBeLessThanOrEqual(2);
  });
  it("con un archivio di piatti veri aggiunge l'alimento con un piatto adatto, non con un ingrediente", () => {
    const salmone = pasto("cena", "Salmone con patate e broccoli", [{ nome: "salmone", categoria: "pesce" }, { nome: "patate", categoria: "tuberi" }, { nome: "broccoli", categoria: "verdura" }], 560);
    const p = piano(sette(() => RISO));
    const r = rispettaFrequenze(p, [f("pesce", 2)], 7, { candidati: (tipo, alimento) => (tipo === "cena" && alimento === "pesce" ? [salmone] : []) });
    expect(r.rispettato).toBe(true);
    expect(giorniCon(r.piano, "pesce")).toEqual([1, 5]);
    const aggiunta = r.piano.giorni[1].pasti.find((m) => m.nome === salmone.nome);
    expect(aggiunta?.tipo).toBe("cena");
    expect(aggiunta?.ingredienti.map((i) => i.nome)).toEqual(["salmone", "patate", "broccoli"]);   // il piatto intero, non un ingrediente aggiunto
    expect(Math.abs((aggiunta?.kcal ?? 0) - 620)).toBeLessThan(10);                              // porzione adattata al posto sostituito
    expect(r.piano.giorni[1].pasti.map((m) => m.tipo)).toEqual(["colazione", "pranzo", "cena"]);
  });
  it("l'archivio non può introdurre alimenti vietati in quel giorno", () => {
    const misto = pasto("cena", "Pollo e pesce", [{ nome: "pollo", categoria: "carne" }, { nome: "branzino", categoria: "pesce" }]);
    const p = piano(sette(() => RISO));
    const r = rispettaFrequenze(p, [f("pesce", 1), f("carne", 0)], 7, { candidati: (_t, a, vietati) => (a === "pesce" && !vietati.includes("carne") ? [misto] : []) });
    expect(r.rispettato).toBe(false);                                      // l'unico piatto con pesce contiene carne, che è vietata
    expect(giorniCon(r.piano, "carne")).toEqual([]);
  });
  it("quando i piatti del piano non bastano, un piatto neutro dell'archivio toglie l'alimento senza introdurne altri", () => {
    // legumi in tutti i giorni, ma ne servono 2; gli unici altri piatti del piano hanno il pesce, vietato in quei giorni
    const p = piano(sette((i) => (i < 2 ? LEGUMI : PESCE)), sette(() => LEGUMI));
    const pollo = pasto("pranzo", "Pollo con riso e zucchine", [{ nome: "pollo", categoria: "carne" }, { nome: "riso", categoria: "cereali" }]);
    const cena = pasto("cena", "Tacchino con patate", [{ nome: "tacchino", categoria: "carne" }, { nome: "patate", categoria: "tuberi" }]);
    const senza = rispettaFrequenze(p, [f("ceci", 2), f("branzino", 0)], 7);
    expect(senza.rispettato).toBe(false);
    const con = rispettaFrequenze(p, [f("ceci", 2), f("branzino", 0)], 7, { candidati: (t) => (t === "pranzo" ? [pollo] : t === "cena" ? [cena] : []) });
    expect(con.rispettato).toBe(true);
    expect(giorniCon(con.piano, "ceci")).toHaveLength(2);
    expect(giorniCon(con.piano, "branzino")).toEqual([]);
    const prima = new Set([...piatti(p), pollo.nome, cena.nome]);
    for (const n of piatti(con.piano)) expect(prima.has(n)).toBe(true);
  });
  it("alimenti diversi non vengono pretesi nello stesso giorno, se si può evitare (manzo 1, pollo 1, legumi 3)", () => {
    const p = piano(sette(() => LEGUMI), sette(() => PESCE));
    const manzo = (tipo: string) => pasto(tipo, "Manzo con patate e insalata", [{ nome: "manzo", categoria: "carne" }, { nome: "patate", categoria: "tuberi" }]);
    const pollo = (tipo: string) => pasto(tipo, "Pollo con riso e zucchine", [{ nome: "pollo", categoria: "carne" }, { nome: "riso", categoria: "cereali" }]);
    const neutro = (tipo: string) => pasto(tipo, "Tacchino con farro e spinaci", [{ nome: "tacchino", categoria: "carne" }, { nome: "farro", categoria: "cereali" }]);
    const candidati = (tipo: string, alimento: string) => (alimento === "manzo" ? [manzo(tipo)] : alimento === "pollo" ? [pollo(tipo)] : [neutro(tipo)]);
    const e = rispettaFrequenze(p, [f("manzo", 1), f("pollo", 1), f("ceci", 3)], 7, { candidati });
    expect(e.rispettato).toBe(true);
    const gm = giorniCon(e.piano, "manzo"), gp = giorniCon(e.piano, "pollo");
    expect(gm).toHaveLength(1);
    expect(gp).toHaveLength(1);
    expect(gm[0]).not.toBe(gp[0]);
    expect(giorniCon(e.piano, "ceci")).toHaveLength(3);
  });
  it("«formaggi» comprende mozzarella, ricotta, parmigiano e simili", () => {
    const mozz = pasto("cena", "Insalata di mozzarella e pomodori", [{ nome: "mozzarella", categoria: "latticini" }, { nome: "pomodori", categoria: "verdura" }]);
    expect(pastoHa(mozz, "formaggi")).toBe(true);
    expect(pastoHa(mozz, "formaggio")).toBe(true);
    const yogurt = pasto("colazione", "Yogurt e avena", [{ nome: "yogurt greco", categoria: "latticini" }]);
    expect(pastoHa(yogurt, "formaggi")).toBe(false);
  });
  it("14 alimenti obbligatori per 14 pasti (7 pranzi e 7 cene): uno per pasto, piatti interi", () => {
    const cibi = ["pollo", "tacchino", "manzo", "vitello", "maiale", "coniglio", "branzino", "orata", "merluzzo", "salmone", "tonno", "ceci", "lenticchie", "uova"];
    const p = piano(sette(() => PESCE), sette(() => LEGUMI));
    const candidati = (tipo: string, alimento: string) =>
      cibi.filter((c) => !alimento || c === alimento).map((c) => pasto(tipo, `${c} con riso e verdure`, [{ nome: c, categoria: "x" }, { nome: "riso", categoria: "cereali" }, { nome: "zucchine", categoria: "verdura" }]));
    const e = rispettaFrequenze(p, cibi.map((c) => f(c, 1)), 7, { candidati });
    expect(e.rispettato).toBe(true);
    for (const c of cibi) expect(giorniCon(e.piano, c)).toHaveLength(1);
    for (const g of e.piano.giorni) {
      const principali = g.pasti.filter((m) => m.tipo !== "colazione");
      expect(principali).toHaveLength(2);
      expect(new Set(principali.map((m) => m.nome)).size).toBe(2);
    }
    const ammessi = new Set([...piatti(p), ...cibi.map((c) => `${c} con riso e verdure`)]);
    for (const n of piatti(e.piano)) expect(ammessi.has(n)).toBe(true);
  });
  describe("gerarchia dei pasti: pranzo e cena, poi colazione, poi spuntino e merenda", () => {
    const tipoDi = (p: Piano, cibo: string) => p.giorni.flatMap((g) => g.pasti.filter((m) => pastoHa(m, cibo)).map((m) => m.tipo));
    const piatto = (tipo: string, c: string) => pasto(tipo, `${c} con riso e verdure`, [{ nome: c, categoria: "x" }, { nome: "riso", categoria: "cereali" }, { nome: "zucchine", categoria: "verdura" }]);
    const candidatiDi = (cibi: string[]) => (tipo: string, alimento: string) => cibi.filter((c) => !alimento || c === alimento).map((c) => piatto(tipo, c));
    const conColazioneUova = (): Piano => {
      const p = piano(sette(() => PESCE), sette(() => LEGUMI));
      [0, 2, 4].forEach((i) => { p.giorni[i].pasti[0] = pasto("colazione", `Uova strapazzate ${i}`, [UOVA]); });
      return p;
    };
    it("uova 3 volte: stanno solo in pranzo e cena, divise tra i due, mai a colazione", () => {
      const p = conColazioneUova();
      expect(frequenzeRispettate(p, [f("uova", 3)], 7)).toBe(false);          // 3 giorni sì, ma a colazione: la gerarchia non è rispettata
      const e = rispettaFrequenze(p, [f("uova", 3)], 7, { candidati: candidatiDi(["uova"]) });
      expect(e.rispettato).toBe(true);
      expect(giorniCon(e.piano, "uova")).toHaveLength(3);
      const tipi = tipoDi(e.piano, "uova");
      expect(tipi.every((t) => t === "pranzo" || t === "cena")).toBe(true);
      expect(Math.abs(tipi.filter((t) => t === "pranzo").length - tipi.filter((t) => t === "cena").length)).toBe(1);
      expect(e.piano.giorni.every((g) => !pastoHa(g.pasti[0], "uova"))).toBe(true);
    });
    it("8 alimenti: occupano 8 pasti principali, gli altri 6 restano quelli del piano (li sceglie l'IA)", () => {
      const cibi = ["pollo", "tacchino", "manzo", "vitello", "maiale", "coniglio", "orata", "merluzzo"];
      const p = piano(sette(() => PESCE), sette(() => LEGUMI));
      const e = rispettaFrequenze(p, cibi.map((c) => f(c, 1)), 7, { candidati: candidatiDi(cibi) });
      expect(e.rispettato).toBe(true);
      const principali = e.piano.giorni.flatMap((g) => g.pasti.filter((m) => m.tipo !== "colazione"));
      const inventati = principali.filter((m) => m.nome.endsWith("con riso e verdure"));
      expect(inventati).toHaveLength(8);
      expect(principali.filter((m) => !m.nome.endsWith("con riso e verdure"))).toHaveLength(6); // intatti
      expect(tipoDi(e.piano, "pollo").concat(tipoDi(e.piano, "orata")).every((t) => t !== "colazione")).toBe(true);
    });
    it("14 alimenti (anche ripetuti, come uova 3 + pollo 2 + …) riempiono tutti i pasti principali", () => {
      const cibi: [string, number][] = [["uova", 3], ["pollo", 2], ["manzo", 1], ["orata", 2], ["salmone", 1], ["ceci", 2], ["lenticchie", 1], ["tacchino", 1], ["merluzzo", 1]];
      const p = conColazioneUova();
      const e = rispettaFrequenze(p, cibi.map(([c, k]) => f(c, k)), 7, { candidati: candidatiDi(cibi.map(([c]) => c)) });
      expect(e.rispettato).toBe(true);
      for (const [c, k] of cibi) expect(giorniCon(e.piano, c)).toHaveLength(k);
      expect(e.piano.giorni.every((g) => g.pasti.filter((m) => m.tipo !== "colazione").every((m) => cibi.some(([c]) => pastoHa(m, c))))).toBe(true);
      expect(tipoDi(e.piano, "uova").every((t) => t !== "colazione")).toBe(true);
    });
    it("15 alimenti per 14 pasti principali: il quindicesimo va a colazione, non a spuntino o merenda", () => {
      const cibi = ["pollo", "tacchino", "manzo", "vitello", "maiale", "coniglio", "orata", "merluzzo", "salmone", "tonno", "ceci", "lenticchie", "uova", "branzino", "trota"];
      const p: Piano = { giorni: piano(sette(() => PESCE), sette(() => LEGUMI)).giorni.map((g) => ({ ...g, pasti: [...g.pasti, pasto("spuntino", "Mela", [{ nome: "mela", categoria: "frutta" }]), pasto("merenda", "Yogurt", [{ nome: "yogurt", categoria: "latticini" }])] })) };
      const cand = (tipo: string, alimento: string) => (tipo === "pranzo" || tipo === "cena" || tipo === "colazione" ? candidatiDi(cibi)(tipo, alimento) : []);
      const e = rispettaFrequenze(p, cibi.map((c) => f(c, 1)), 7, { candidati: cand });
      expect(e.rispettato).toBe(true);
      const fuori = e.piano.giorni.flatMap((g) => g.pasti.filter((m) => m.tipo !== "pranzo" && m.tipo !== "cena" && cibi.some((c) => pastoHa(m, c))));
      expect(fuori.map((m) => m.tipo)).toEqual(["colazione"]);
    });
  });
  it("alimenti obbligatori dello stesso gruppo (pollo e manzo: carne; ceci e lenticchie: legumi) vanno in giorni diversi", () => {
    const p = piano(sette(() => PESCE), sette(() => RISO));
    const piatto = (tipo: string, c: string, cat: string) => pasto(tipo, `${c} con patate e zucchine`, [{ nome: c, categoria: cat }, { nome: "patate", categoria: "tuberi" }, { nome: "zucchine", categoria: "verdura" }]);
    const cand = (tipo: string, alimento: string) => [["pollo", "carne"], ["manzo", "carne"], ["ceci", "legumi"], ["lenticchie", "legumi"]].filter(([c]) => !alimento || c === alimento).map(([c, cat]) => piatto(tipo, c, cat));
    const e = rispettaFrequenze(p, [f("pollo", 2), f("manzo", 2), f("ceci", 2), f("lenticchie", 2)], 7, { candidati: cand });
    expect(e.rispettato).toBe(true);
    const comuni = (a: string, b: string) => giorniCon(e.piano, a).filter((d) => giorniCon(e.piano, b).includes(d));
    expect(comuni("pollo", "manzo")).toEqual([]);
    expect(comuni("ceci", "lenticchie")).toEqual([]);
  });
  it("«legumi» 4 volte: si usano legumi diversi, non sempre gli stessi", () => {
    const p = piano(sette(() => PESCE), sette(() => RISO));
    const tipi = ["ceci", "lenticchie", "fagioli borlotti", "cicerchie", "ceci neri", "piselli"];
    const cand = (tipo: string, alimento: string) => (alimento === "legumi" ? tipi.map((l) => pasto(tipo, `${l} con patate e zucchine`, [{ nome: l, categoria: "legumi" }, { nome: "patate", categoria: "tuberi" }, { nome: "zucchine", categoria: "verdura" }])) : []);
    const e = rispettaFrequenze(p, [f("legumi", 4)], 7, { candidati: cand });
    expect(e.rispettato).toBe(true);
    const usati = e.piano.giorni.flatMap((g) => g.pasti.flatMap((m) => m.ingredienti.filter((i) => i.categoria === "legumi").map((i) => i.nome)));
    expect(usati).toHaveLength(4);
    expect(new Set(usati).size).toBe(4);                                      // quattro legumi diversi
  });
  it("più frequenze insieme: nessuna mossa ne rompe un'altra", () => {
    const p = piano(sette((i) => (i % 2 ? PESCE : LEGUMI)), sette((i) => (i % 3 === 0 ? CARNE : RISO)));
    const fr = [f("pesce", 3), f("ceci", 3), f("pollo", 3)];
    const r = rispettaFrequenze(p, fr, 7);
    expect(frequenzeRispettate(r.piano, fr, 7)).toBe(r.rispettato);
    if (r.rispettato) expect(giorniCon(r.piano, "pesce")).toHaveLength(3);
  });
  it("piano più corto di 7 giorni: l'atteso si adatta", () => {
    const p = piano(sette((i) => (i === 0 ? PESCE : RISO)).slice(0, 3));
    const r = rispettaFrequenze(p, [f("pesce", 3)], 3);                   // 3 volte su 7 in 3 giorni = 1 giorno
    expect(r.rispettato).toBe(true);
    expect(giorniCon(r.piano, "pesce")).toHaveLength(1);
    const troppi = rispettaFrequenze(piano(sette(() => PESCE).slice(0, 3)), [f("pesce", 3)], 3);   // pesce a cena in tutti i giorni, nessun'altra cena
    expect(troppi.rispettato).toBe(false);                                                      // senza un altro piatto non si inventa nulla
  });
  it("trova l'alimento anche dalla categoria e ignora maiuscole e spazi", () => {
    const p = piano(sette((i) => (i < 5 ? PESCE : RISO)));
    const r = rispettaFrequenze(p, [f("  PESCE ", 2)], 7);
    expect(r.rispettato).toBe(true);
    expect(frequenzeRispettate(r.piano, [f("pesce", 2)], 7)).toBe(true);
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
  it("obblighi in contraddizione: non finge, e lo riconosce senza bisogno dell'IA", () => {
    const p = piano(sette((i) => (i < 3 ? PESCE : RISO)));
    const r = rispettaFrequenze(p, [f("pesce", 3), f("pesce", 0)], 7);
    expect(r.rispettato).toBe(false);
    expect(r.contraddittorio).toBe(true);
    expect(rispettaFrequenze(p, [f("pesce", 3)], 7).contraddittorio).toBe(false);
    expect(rispettaFrequenze(p, [f("pesce", 5), f("legumi", 2)], 7).contraddittorio).toBe(false);
    expect(frequenzeRispettate(r.piano, [f("pesce", 3), f("pesce", 0)], 7)).toBe(false);
  });
  it("«pesce» in 3 giorni e «branzino» mai: basta sostituire i piatti con branzino con un altro pesce, se c'è", () => {
    const orata = pasto("cena", "Orata con patate", [{ nome: "orata", categoria: "pesce" }, { nome: "patate", categoria: "tuberi" }]);
    const p = piano(sette((i) => (i < 3 ? PESCE : RISO)));
    const r = rispettaFrequenze(p, [f("pesce", 3), f("branzino", 0)], 7, { candidati: (t, a) => (t === "cena" && a === "pesce" ? [orata, pasto("cena", "Branzino al cartoccio", [PESCE])] : []) });
    expect(r.rispettato).toBe(true);
    expect(giorniCon(r.piano, "branzino")).toEqual([]);
    expect(giorniCon(r.piano, "pesce")).toHaveLength(3);
  });
  it("alimento senza nome: ignorato", () => {
    expect(rispettaFrequenze(piano(sette(() => RISO)), [f("   ", 3)], 7).modificato).toBe(false);
  });
});

describe("vincoli di un giorno e verifica dei giorni rifatti dall'IA", () => {
  const p = piano(sette((i) => (i < 6 ? PESCE : RISO)));
  const v = vincoliPerGiorno(p, [f("pesce", 3), f("ceci", 0)], 7);
  it("per ogni giorno: cosa deve esserci e cosa no", () => {
    expect(v).toHaveLength(7);
    expect(v.map((x) => x.includi)).toEqual([[], ["pesce"], [], ["pesce"], [], ["pesce"], []]);
    expect(v.every((x) => x.escludi.includes("ceci"))).toBe(true);
    expect(v[1].escludi).toEqual(["ceci"]);
    expect(v[0].escludi).toEqual(["pesce", "ceci"]);
  });
  it("giornoRispetta", () => {
    expect(giornoRispetta(p.giorni[1], v[1])).toBe(true);        // ha il pesce, niente ceci
    expect(giornoRispetta(p.giorni[0], v[0])).toBe(false);       // ha il pesce ma non deve
  });
  const tipi = ["colazione", "pranzo", "cena"];
  const giornoOk = (nomeCena: string, ing: Ing[], extra = {}) => ({ nome: "Martedì", pasti: [
    { ...pasto("colazione", "Yogurt con avena e frutta", [{ nome: "yogurt", categoria: "latticini" }, { nome: "avena", categoria: "cereali" }, { nome: "mela", categoria: "frutta" }], 400), ...extra },
    { ...pasto("pranzo", "Pasta al pomodoro con ricotta", [{ nome: "pasta", categoria: "cereali" }, { nome: "pomodori", categoria: "verdura" }, { nome: "ricotta", categoria: "latticini" }], 900) },
    pasto("cena", nomeCena, ing, 800)] });
  it("un giorno buono passa", () => {
    const g = giornoOk("Branzino con patate e fagiolini", [{ nome: "branzino", categoria: "pesce" }, { nome: "patate", categoria: "tuberi" }, { nome: "fagiolini", categoria: "verdura" }]);
    expect(verificaGiorno(g, { includi: ["pesce"], escludi: ["ceci"] }, tipi, 2100)).toEqual([]);
  });
  it("manca l'alimento, o c'è quello vietato, o mancano pasti, o le calorie sono lontane", () => {
    const senza = giornoOk("Pollo con riso e zucchine", [{ nome: "pollo", categoria: "carne" }, { nome: "riso", categoria: "cereali" }, { nome: "zucchine", categoria: "verdura" }]);
    expect(verificaGiorno(senza, { includi: ["pesce"], escludi: [] }, tipi, 2100)).toEqual(["manca «pesce», che deve esserci come ingrediente principale di un piatto"]);
    expect(verificaGiorno(senza, { includi: [], escludi: ["pollo"] }, tipi, 2100)).toEqual(["contiene «pollo», che non deve esserci"]);
    expect(verificaGiorno({ ...senza, pasti: senza.pasti.slice(0, 2) }, { includi: [], escludi: [] }, tipi, 2100)[0]).toMatch(/i pasti devono essere esattamente/);
    expect(verificaGiorno(senza, { includi: [], escludi: [] }, tipi, 3500)[0]).toMatch(/le calorie del giorno sono 2100/);
  });
  it("un piatto insensato (carne e pesce insieme) fa respingere il giorno", () => {
    const g = giornoOk("Branzino e pollo con patate", [{ nome: "branzino", categoria: "pesce" }, { nome: "pollo", categoria: "carne" }, { nome: "patate", categoria: "tuberi" }, { nome: "fagiolini", categoria: "verdura" }]);
    expect(verificaGiorno(g, { includi: ["pesce"], escludi: [] }, tipi, 2100).some((x) => /unisce carne e pesce|unisce pesce e carne/.test(x))).toBe(true);
  });
});

describe("note e porzioni", () => {
  it("descrive dove compare ogni alimento obbligatorio", () => {
    const p = piano(sette((i) => (i % 3 === 0 ? PESCE : RISO)));
    expect(descriviObblighi(p, [f("pesce", 3), f("carne", 0)], 7)).toEqual([
      "Obbligo rispettato: «pesce» compare in esattamente 3 giorni (Lunedì, Giovedì, Domenica).",
      "Obbligo rispettato: «carne» non compare in nessun giorno.",
    ]);
  });
  it("scalaAlleCalorie: stesse proporzioni, calorie volute, quantità in multipli di 5 g, senza segno «manuale»", () => {
    const m = { ...pasto("cena", "Salmone con patate", [{ nome: "salmone", categoria: "pesce", grammi: 150 }, { nome: "patate", categoria: "tuberi", grammi: 250 }]), manuale: true };
    const s = scalaAlleCalorie(m, 930);                                   // il piatto contiene 620 kcal: porzione x1,5
    expect(s.ingredienti.map((i) => i.grammi)).toEqual([225, 375]);
    expect(Math.abs(s.kcal - 930)).toBeLessThanOrEqual(5);
    expect(s.nome).toBe(m.nome); expect("manuale" in s).toBe(false);
    expect(scalaAlleCalorie(m, 5000).kcal).toBeLessThanOrEqual(1245);     // mai oltre il doppio
    expect(pastoHa(s, "salmone")).toBe(true);
    expect(m.ingredienti[0].grammi).toBe(150);                             // l'originale non cambia
  });
});

describe("garanzia su molti piani casuali", () => {
  const rnd = (seme: number) => () => { seme = (seme * 1664525 + 1013904223) % 4294967296; return seme / 4294967296; };
  const INGREDIENTI: Ing[] = [PESCE, LEGUMI, CARNE, RISO, UOVA, { nome: "tofu", categoria: "legumi" }, { nome: "salmone", categoria: "pesce" }, { nome: "verdure" }];
  const ALIMENTI = ["pesce", "legumi", "carne", "uova", "riso"];
  it("700 piani e frequenze casuali: mai un piatto alterato, mai un risultato peggiore, e se dice «rispettato» lo è davvero", () => {
    const r = rnd(12345);
    const scegli = <T,>(a: T[]) => a[Math.floor(r() * a.length)];
    let rispettati = 0;
    for (let caso = 0; caso < 700; caso++) {
      const giorni = 1 + Math.floor(r() * 7), tipi = ["colazione", "spuntino", "pranzo", "merenda", "cena"].filter(() => r() < 0.7);
      if (!tipi.length) tipi.push("pranzo");
      const p: Piano = { giorni: Array.from({ length: giorni }, (_, d) => ({ nome: NOMI[d], pasti: tipi.map((t, m) => pasto(t, `g${d}m${m}`, [scegli(INGREDIENTI), ...(r() < 0.4 ? [scegli(INGREDIENTI)] : [])])) })) };
      const freq = [...ALIMENTI].sort(() => r() - 0.5).slice(0, 1 + Math.floor(r() * 3)).map((a) => f(a, Math.floor(r() * 9)));
      const copia = JSON.stringify(p);
      const ris = rispettaFrequenze(p, freq, giorni);
      expect(JSON.stringify(p)).toBe(copia);
      expect(frequenzeRispettate(ris.piano, freq, giorni), `caso ${caso}`).toBe(ris.rispettato);
      if (ris.rispettato) rispettati++;
      // nessun piatto alterato: nome e ingredienti sono quelli di un piatto che c'era
      const orig = new Map(p.giorni.flatMap((g) => g.pasti.map((m) => [m.nome, m.ingredienti.map((i) => i.nome).join(",")] as const)));
      for (const g of ris.piano.giorni) for (const m of g.pasti) expect(orig.get(m.nome), `caso ${caso}`).toBe(m.ingredienti.map((i) => i.nome).join(","));
      expect(ris.piano.giorni.map((g) => g.pasti.map((m) => m.tipo))).toEqual(p.giorni.map((g) => g.pasti.map((m) => m.tipo)));
      // se non è riuscito, dice quali giorni rifare
      if (!ris.rispettato) expect(ris.giorniDaRifare.length).toBeGreaterThan(0);
    }
    expect(rispettati).toBeGreaterThan(100); // una parte consistente si risolve solo riorganizzando i piatti
  });
});
