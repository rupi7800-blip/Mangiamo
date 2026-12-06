import { describe, expect, it } from "vitest";
import { GIORNI_SETTIMANA, type Piano } from "./schema";
import { applicaPastiFissi, nomiGiorni, perTipo, pulisciPastiFissi, type PastoFisso } from "./pasti-fissi";
import { ricalcolaEsito } from "./ricalcolo";

const pasto = (tipo: string, nome: string, manuale?: boolean) => ({ tipo, nome, ingredienti: [{ nome: "riso", grammi: 80 }], kcal: 400, proteine: 10, carboidrati: 60, grassi: 8, minuti: 10, costoEuro: 1, procedimento: "", ...(manuale ? { manuale } : {}) });
const piano = (): Piano => ({ giorni: GIORNI_SETTIMANA.map((nome) => ({ nome, pasti: [pasto("colazione", "Latte"), pasto("pranzo", "Pasta"), pasto("cena", "Zuppa")] })) });
const fisso = (tipo: string, nome: string, giorni: number[]): PastoFisso => ({ id: nome, giorni, pasto: { ...pasto(tipo, nome), manuale: true } });

describe("pasti fissi", () => {
  it("sostituiscono il pasto dello stesso tipo solo nei giorni scelti", () => {
    const p = applicaPastiFissi(piano(), [fisso("pranzo", "Riso e lenticchie", [0, 2])]);
    expect(p.giorni.map((g) => g.pasti.find((x) => x.tipo === "pranzo")?.nome)).toEqual(["Riso e lenticchie", "Pasta", "Riso e lenticchie", "Pasta", "Pasta", "Pasta", "Pasta"]);
    expect(p.giorni[0].pasti.find((x) => x.nome === "Riso e lenticchie")?.manuale).toBe(true);
    expect(p.giorni[1].pasti).toHaveLength(3);
  });
  it("se il tipo non c'è lo aggiungono nella posizione giusta", () => {
    const p = applicaPastiFissi(piano(), [fisso("merenda", "Yogurt", [4])]);
    expect(p.giorni[4].pasti.map((x) => x.tipo)).toEqual(["colazione", "pranzo", "merenda", "cena"]);
    expect(p.giorni[3].pasti).toHaveLength(3);
  });
  it("ripetere l'operazione non crea doppioni; due fissi dello stesso tipo stanno insieme", () => {
    const f = [fisso("pranzo", "A", [0]), fisso("pranzo", "B", [0])];
    const una = applicaPastiFissi(piano(), f);
    expect(una.giorni[0].pasti.filter((x) => x.tipo === "pranzo").map((x) => x.nome)).toEqual(["A", "B"]);
    expect(applicaPastiFissi(una, f)).toEqual(una);
  });
  it("con un piano più corto ignora i giorni mancanti", () => {
    const corto = { giorni: piano().giorni.slice(0, 3) };
    expect(applicaPastiFissi(corto, [fisso("cena", "Pizza", [5])])).toEqual(corto);
  });
  it("catalogo per tipo, nomi dei giorni e pulizia dei dati salvati", () => {
    expect(perTipo([fisso("cena", "C", [0]), fisso("colazione", "A", [0])]).map((g) => g.tipo)).toEqual(["colazione", "cena"]);
    expect(nomiGiorni([0, 1, 2, 3, 4, 5, 6])).toBe("ogni giorno");
    expect(nomiGiorni([0, 6])).toBe("Lun, Dom");
    const sporco = [fisso("pranzo", "Ok", [1, 1, 9, 3]), { id: "x", giorni: [1], pasto: { tipo: "pranzo" } }, { id: "y", giorni: [], pasto: pasto("pranzo", "Senza giorni") }, 5, null];
    const pulito = pulisciPastiFissi(sporco);
    expect(pulito).toHaveLength(1);
    expect(pulito[0].giorni).toEqual([1, 3]);
    expect(pulisciPastiFissi("boh")).toEqual([]);
  });
  it("dopo averli messi si possono ricalcolare controlli e spesa", () => {
    const base = { obiettivo: { kcal: 2000, proteineG: 100, carboidratiG: 250, grassiG: 60 }, calorieAutomatiche: true, piano: piano(), avvisi: [], spesa: [], nota: "", richiesta: null };
    const e = ricalcolaEsito(base, applicaPastiFissi(base.piano, [fisso("pranzo", "Riso e lenticchie", [0])]));
    expect(e.piano.giorni[0].pasti[1].nome).toBe("Riso e lenticchie");
    expect(e.spesa.length).toBeGreaterThan(0);
  });
});
