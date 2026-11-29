import { describe, expect, it } from "vitest";
import { formattaEuro, riepilogoCosto, sommaCosti } from "./spesa";
import { GIORNI_SETTIMANA } from "./schema";

const pasto = (costoEuro: number) => ({ tipo: "pranzo", nome: "x", ingredienti: [], kcal: 500, proteine: 20, carboidrati: 60, grassi: 15, minuti: 10, costoEuro, procedimento: "" });
const piano = (giorni: number, costi: number[]) => ({ giorni: GIORNI_SETTIMANA.slice(0, giorni).map((nome) => ({ nome, pasti: costi.map(pasto) })) });

describe("totale della spesa", () => {
  it("somma i costi di tutti i pasti del piano", () => {
    const r = riepilogoCosto(piano(7, [1.5, 2.5, 4]), undefined);
    expect(r.totale).toBe(56);      // 8 € al giorno per 7 giorni
    expect(r.settimanale).toBe(56);
    expect(r.giorni).toBe(7);
    expect(r.budget).toBeUndefined();
    expect(r.differenza).toBeUndefined();
  });
  it("niente errori di arrotondamento sui centesimi", () => {
    expect(riepilogoCosto(piano(1, [0.1, 0.2, 0.7, 1.15]), undefined).totale).toBe(2.15);
    expect(riepilogoCosto(piano(7, [0.1]), undefined).totale).toBe(0.7);
  });
  it("con meno di 7 giorni calcola l'equivalente settimanale", () => {
    const r = riepilogoCosto(piano(3, [4, 4, 4]), undefined);   // 36 € in 3 giorni
    expect(r.totale).toBe(36);
    expect(r.settimanale).toBe(84);
  });
  it("confronta con il budget: resta o è superato", () => {
    expect(riepilogoCosto(piano(7, [3, 3, 3]), 70)).toMatchObject({ settimanale: 63, budget: 70, differenza: 7 });
    expect(riepilogoCosto(piano(7, [4, 4, 4]), 70)).toMatchObject({ settimanale: 84, budget: 70, differenza: -14 });
    expect(riepilogoCosto(piano(3, [4, 4, 4]), 70).differenza).toBe(-14);   // si confronta il settimanale con il budget settimanale
  });
  it("un budget vuoto, zero o negativo non conta", () => {
    for (const b of [undefined, 0, -5]) expect(riepilogoCosto(piano(7, [1]), b).budget).toBeUndefined();
  });
  it("costi mancanti o non numerici valgono zero", () => {
    const p = piano(1, [2, 3]); (p.giorni[0].pasti[1] as { costoEuro: number }).costoEuro = NaN;
    expect(riepilogoCosto(p, undefined).totale).toBe(2);
    expect(riepilogoCosto({ giorni: [] }, 50)).toMatchObject({ totale: 0, settimanale: 0, giorni: 0 });
  });
  it("somma più persone; il budget solo se ce l'hanno tutte", () => {
    const a = riepilogoCosto(piano(7, [3, 3, 3]), 70), b = riepilogoCosto(piano(7, [2, 2, 2]), 50);
    expect(sommaCosti([a, b])).toEqual({ totale: 105, settimanale: 105, budget: 120, differenza: 15 });
    const senza = riepilogoCosto(piano(7, [2, 2, 2]), undefined);
    expect(sommaCosti([a, senza])).toEqual({ totale: 105, settimanale: 105 });
    expect(sommaCosti([])).toEqual({ totale: 0, settimanale: 0 });
  });
  it("formatta in euro con la virgola", () => {
    expect(formattaEuro(68.4)).toBe("68,40 €");
    expect(formattaEuro(0)).toBe("0,00 €");
    expect(formattaEuro(1234.567)).toBe("1234,57 €");
    expect(formattaEuro(0.1 + 0.2)).toBe("0,30 €");
  });
});
