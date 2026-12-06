import { describe, expect, it } from "vitest";
import { aggiungiPrezzi, costoReale, MAX_PREZZI, prezzoDaRiga, pulisciPrezzi, trovaPrezzo, unisciPrezzi } from "./spese-reali";
import type { Piano } from "./schema";

const pasto = (nome: string, costoEuro: number, ing: [string, number][]) =>
  ({ tipo: "pranzo", nome, kcal: 500, proteine: 20, carboidrati: 50, grassi: 10, minuti: 10, costoEuro, ingredienti: ing.map(([n, grammi]) => ({ nome: n, grammi })) });
const piano = { giorni: [{ nome: "Lunedì", pasti: [pasto("Pasta al pomodoro", 3, [["pasta", 100], ["passata di pomodoro", 100]])] }] } as unknown as Piano;

describe("spese reali", () => {
  it("trasforma una riga di scontrino in euro al chilo", () => {
    expect(prezzoDaRiga({ nome: "Pasta", quantita: 500, unita: "g", importo: 0.9 })?.prezzoKg).toBe(1.8);
    expect(prezzoDaRiga({ nome: "Latte", quantita: 1.5, unita: "l", importo: 1.8 })?.prezzoKg).toBe(1.2);
    expect(prezzoDaRiga({ nome: "Uova", quantita: 6, unita: "pz", importo: 2 })).toBeNull();
    expect(prezzoDaRiga({ nome: "Pane", quantita: null, unita: "kg", importo: 2 })).toBeNull();
    expect(prezzoDaRiga({ nome: "Pane", quantita: 1, unita: "kg", importo: 0 })).toBeNull();
  });
  it("aggiorna lo stesso prodotto e rispetta il massimo", () => {
    const a = aggiungiPrezzi([], [prezzoDaRiga({ nome: "Pasta", quantita: 1, unita: "kg", importo: 2 })!])!;
    expect(aggiungiPrezzi(a, [prezzoDaRiga({ nome: "pasta", quantita: 1, unita: "kg", importo: 3 })!])).toEqual([expect.objectContaining({ prezzoKg: 3 })]);
    const molti = Array.from({ length: MAX_PREZZI + 1 }, (_, i) => ({ id: `x${i}`, nome: `x${i}`, prezzoKg: 1 }));
    expect(aggiungiPrezzi([], molti)).toBeNull();
    expect(unisciPrezzi([a, [{ id: "pasta", nome: "Pasta", prezzoKg: 5 }]])[0].prezzoKg).toBe(5);
  });
  it("pulisce dati sporchi", () => {
    expect(pulisciPrezzi([{ nome: "a b", prezzoKg: 2 }, { nome: "", prezzoKg: 1 }, { nome: "x", prezzoKg: -1 }, null, "x"])).toHaveLength(1);
    expect(pulisciPrezzi("no")).toEqual([]);
  });
  it("abbina gli ingredienti ai prezzi", () => {
    const p = [{ id: "pasta-di-semola", nome: "pasta di semola", prezzoKg: 2 }, { id: "pomodoro", nome: "pomodoro", prezzoKg: 3 }];
    expect(trovaPrezzo("pasta", p)?.id).toBe("pasta-di-semola");
    expect(trovaPrezzo("passata di pomodoro", p)?.id).toBe("pomodoro");
    expect(trovaPrezzo("tonno", p)).toBeNull();
  });
  it("calcola il costo reale con la stima per la parte senza prezzo", () => {
    expect(costoReale(piano, [])).toBeNull();
    expect(costoReale(piano, [{ id: "tonno", nome: "tonno", prezzoKg: 20 }])).toBeNull();
    const c = costoReale(piano, [{ id: "pasta", nome: "pasta", prezzoKg: 2 }])!;
    // pasta 100 g a 2 €/kg = 0,20 €; l'altra metà del peso usa metà della stima (1,50 €)
    expect(c.totale).toBe(1.7);
    expect(c.settimanale).toBe(11.9);
    expect(c.copertura).toBe(0.5);
    expect(c.senzaPrezzo).toEqual(["passata di pomodoro"]);
  });
});
