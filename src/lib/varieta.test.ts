import { describe, expect, it } from "vitest";
import { GIORNI_SETTIMANA, richiestaSchema, type Piano } from "./schema";
import { giaProposti, ingredientiTroppoRipetuti, pulisciStorico, ricordaPiano, scegliSpunti, MAX_STORICO } from "./varieta";
import { analizzaPiano } from "./bilancio";
import { costruisciRichiesta } from "./ia";
import { costruisciCorpo, DATI_INIZIALI } from "./famiglia";

const pasto = (tipo: string, nome: string, ing: [string, string?][], manuale?: boolean) => ({ tipo, nome, ingredienti: ing.map(([n, categoria]) => ({ nome: n, grammi: 100, ...(categoria ? { categoria } : {}) })), kcal: 600, proteine: 30, carboidrati: 70, grassi: 20, minuti: 15, costoEuro: 2, procedimento: "", ...(manuale ? { manuale } : {}) });
const pianoDi = (pasti: ReturnType<typeof pasto>[][]): Piano => ({ giorni: pasti.map((p, i) => ({ nome: GIORNI_SETTIMANA[i], pasti: p })) });

describe("varietà dei pasti", () => {
  it("segnala una fonte proteica usata più di 2 volte in una settimana", () => {
    const g = (n: string) => [pasto("pranzo", `Pollo ${n}`, [["pollo", "carne"], ["zucchine", "verdura"]])];
    const p = pianoDi([g("al limone"), g("arrosto"), g("in padella"), [pasto("cena", "Salmone al forno", [["salmone", "pesce"]])], [], [], []]);
    const x = ingredientiTroppoRipetuti(p);
    expect(x.find((y) => y.alimento === "pollo")).toMatchObject({ volte: 3, massimo: 2 });
  });
  it("ignora condimenti, alimenti comuni e pasti dell'utente", () => {
    const g = () => [pasto("colazione", "Yogurt", [["yogurt", "latticini"], ["olio", "olio"]]), pasto("cena", "Il mio pollo", [["pollo", "carne"]], true)];
    expect(ingredientiTroppoRipetuti(pianoDi([g(), g(), g(), g(), g()]))).toEqual([]);
  });
  it("le soglie si adattano ai giorni del piano", () => {
    const g = () => [pasto("pranzo", "Pasta e verdure", [["pasta integrale", "cereali"], ["zucchine", "verdura"]])];
    expect(ingredientiTroppoRipetuti(pianoDi([g(), g()])).map((x) => x.alimento)).toEqual([]); // pasta: 2 su 2 giorni, soglia 2
    expect(ingredientiTroppoRipetuti(pianoDi([g(), g(), g(), g(), g()])).map((x) => x.alimento)).toContain("pasta");
  });
  it("ricorda i piatti del piano e li riconosce nei piani successivi", () => {
    const p1 = pianoDi([[pasto("pranzo", "Risotto ai funghi", [["riso", "cereali"], ["funghi", "verdura"]]), pasto("cena", "Mio piatto", [["pane"]], true)]]);
    const storico = ricordaPiano([], p1);
    expect(storico).toHaveLength(1);
    expect(storico[0]).toContain("Risotto ai funghi (");
    const p2 = pianoDi([[pasto("cena", "Funghi e risotto", [["riso"]]), pasto("pranzo", "Orzo con verdure", [["orzo"]])]]);
    expect(giaProposti(p2, storico).map((x) => x.nome)).toEqual(["Funghi e risotto"]);
    expect(ricordaPiano(Array.from({ length: 80 }, (_, i) => `p${i}`), p1)).toHaveLength(MAX_STORICO);
    expect(pulisciStorico(["a", "", 3, "b"])).toEqual(["a", "b"]);
  });
  it("spunti a caso senza ripetizioni, e solo se richiesti", () => {
    const s = scegliSpunti(4, () => 0.3);
    expect(new Set(s).size).toBe(4);
    expect(costruisciCorpo(DATI_INIZIALI).spunti).toBeUndefined();
    expect(costruisciCorpo(DATI_INIZIALI, true).spunti).toHaveLength(4);
  });
  it("entra nella richiesta, nel prompt e nei controlli", () => {
    const r = richiestaSchema.parse(costruisciCorpo({ ...DATI_INIZIALI, storicoPiatti: ["Pollo al limone (pollo, riso)"] }, true));
    const ob = { kcal: 2000, proteineG: 100, carboidratiG: 250, grassiG: 60 };
    const testo = costruisciRichiesta(r, ob);
    expect(testo).toContain("Piani precedenti di questa persona");
    expect(testo).toContain("Pollo al limone");
    expect(testo).toContain("ispirati");
    const piano = pianoDi([[pasto("pranzo", "Pollo al limone", [["pollo", "carne"]])]]);
    expect(analizzaPiano(piano, { ...r, giorni: 1, pastiPerGiorno: ["pranzo"] }, ob).some((a) => a.testo.includes("c'era già nei piani precedenti"))).toBe(true);
  });
});

import { ingredientiDiFila } from "./varieta";
describe("ingredientiDiFila", () => {
  const pasto = (n: string) => ({ tipo: "pranzo", nome: "x", ingredienti: [{ nome: n, grammi: 100 }], kcal: 1, proteine: 1, carboidrati: 1, grassi: 1, minuti: 1, costoEuro: 1, procedimento: "" });
  const giorno = (nome: string, n: string) => ({ nome, pasti: [pasto(n)] });
  it("trova ingredienti in 3 giorni di fila", () => {
    const r = ingredientiDiFila({ giorni: [giorno("Lunedì", "spinaci"), giorno("Martedì", "spinaci"), giorno("Mercoledì", "spinaci"), giorno("Giovedì", "zucchine")] });
    expect(r.map((x) => x.alimento)).toEqual(["spinaci"]);
  });
  it("2 giorni vanno bene", () => {
    expect(ingredientiDiFila({ giorni: [giorno("Lunedì", "spinaci"), giorno("Martedì", "spinaci"), giorno("Mercoledì", "zucchine")] })).toEqual([]);
  });
});
