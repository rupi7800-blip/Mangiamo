import { describe, expect, it } from "vitest";
import { scalaPiano, derivaEsito, modoPasti } from "./pasti-famiglia";
import { DATI_INIZIALI, costruisciCorpo, nuovoMembro, type Esito } from "./famiglia";
import { richiestaSchema } from "./schema";
import { obiettivoDa } from "./calcolo";

const piano = { giorni: [{ nome: "Lunedì", pasti: [{ tipo: "pranzo", nome: "Pasta", ingredienti: [{ nome: "pasta", grammi: 80 }], kcal: 500, proteine: 20, carboidrati: 70, grassi: 10, minuti: 20, costoEuro: 2, procedimento: "" }] }] };
const esitoDi = (dati = DATI_INIZIALI): Esito => {
  const corpo = costruisciCorpo(dati);
  return { obiettivo: obiettivoDa(richiestaSchema.parse(corpo)).obiettivo, calorieAutomatiche: true, piano, avvisi: [], spesa: [], nota: "", richiesta: corpo };
};
describe("pasti della famiglia", () => {
  it("scalaPiano non tocca l'originale e moltiplica", () => {
    const x = scalaPiano(piano, 0.5);
    expect(x.giorni[0].pasti[0].ingredienti[0].grammi).toBe(40);
    expect(x.giorni[0].pasti[0].kcal).toBe(250);
    expect(piano.giorni[0].pasti[0].kcal).toBe(500);
  });
  it("uguali: stesse quantità; quantita: seguono il fabbisogno", () => {
    const piccola = nuovoMembro("Anna", { ...DATI_INIZIALI, sesso: "donna", eta: "40", peso: "55", altezza: "160", attivita: "leggera" });
    const rif = esitoDi();
    const u = derivaEsito(rif, piccola, "uguali")!, q = derivaEsito(rif, piccola, "quantita")!;
    expect(u.piano.giorni[0].pasti[0].ingredienti[0].grammi).toBe(80);
    expect(q.piano.giorni[0].pasti[0].ingredienti[0].grammi).toBeLessThan(80);
    expect(q.obiettivo.kcal).toBeLessThan(rif.obiettivo.kcal);
    expect(q.piano.giorni[0].pasti[0].nome).toBe("Pasta");
    expect(q.spesa[0].grammi).toBe(q.piano.giorni[0].pasti[0].ingredienti[0].grammi);
  });
  it("modoPasti: valore non valido = differenti", () => {
    expect(modoPasti([nuovoMembro("A", { ...DATI_INIZIALI, pastiFamiglia: "boh" })])).toBe("diversi");
    expect(modoPasti([nuovoMembro("A", { ...DATI_INIZIALI, pastiFamiglia: "uguali" })])).toBe("uguali");
  });
});
