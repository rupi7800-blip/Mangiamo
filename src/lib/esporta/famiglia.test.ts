import { describe, expect, it } from "vitest";
import { costruisciDocumento, genera, FORMATI, nomeFile, type PersonaEsportata } from "./index";

const persona = (nome: string): PersonaEsportata => ({
  nome,
  piano: { giorni: [{ nome: "Lunedì", pasti: [{ tipo: "pranzo", nome: "Riso", ingredienti: [{ nome: "riso", grammi: 80 }], kcal: 500, proteine: 20, carboidrati: 80, grassi: 10, minuti: 20, costoEuro: 2, procedimento: "" }] }] },
});
const lista = { titoloVoci: "Dai piani di Anna, Luca", voci: [{ nome: "riso", grammi: 160, giaDisponibile: false }], prodotti: [{ testo: "latte", preso: false, di: "Anna" }] };

describe("esportazione di tutta la famiglia", () => {
  const d = new Date(2026, 11, 5);
  it("il file del piano contiene i piani di tutte le persone", () => {
    const doc = costruisciDocumento({ nomeApp: "Mangiamo", data: d, ambito: "piano", persone: [persona("Anna"), persona("Luca")], famiglia: true });
    expect(doc.sezioni.map((s) => s.titolo)).toEqual(["Piano di Anna", "Piano di Luca", "Note"]);
  });
  it("il file della sola lista della spesa nomina tutta la famiglia, nel testo e nel nome del file", () => {
    const doc = costruisciDocumento({ nomeApp: "Mangiamo", data: d, ambito: "spesa", persone: [persona("Anna"), persona("Luca")], lista, famiglia: true });
    expect(doc.sezioni.map((s) => s.titolo)).toEqual(["Lista della spesa", "Note"]);
    expect(doc.sottotitolo).toContain("Anna, Luca");
    expect(nomeFile({ nomeApp: "Mangiamo", ambito: "spesa", persone: ["Anna", "Luca"], data: d, formato: "pdf" })).toContain("famiglia");
  });
  it("piano e lista insieme: tutti i piani e la lista unica", () => {
    const doc = costruisciDocumento({ nomeApp: "Mangiamo", data: d, ambito: "tutto", persone: [persona("Anna"), persona("Luca")], lista, famiglia: true });
    expect(doc.sezioni.map((s) => s.titolo)).toEqual(["Piano di Anna", "Piano di Luca", "Lista della spesa", "Note"]);
  });
  it("foglio ridotto: una sola sezione con giorno, pasto, nome, piatto e ingredienti con le quantità", () => {
    const doc = costruisciDocumento({ nomeApp: "Mangiamo", data: d, ambito: "tutto", persone: [persona("Anna"), persona("Luca")], lista, famiglia: true, ridotto: true });
    expect(doc.sezioni.map((s) => s.titolo)).toEqual(["Piano della famiglia", "Lista della spesa", "Note"]);
    const t = doc.sezioni[0].blocchi[0];
    expect(t.tipo === "tabella" && t.intestazioni).toEqual(["Giorno", "Pasto", "Nome", "Piatto", "Ingredienti e quantità"]);
    expect(t.tipo === "tabella" && t.righe).toEqual([["lunedì", "pranzo", "anna", "riso", "riso 80 gr"], ["lunedì", "pranzo", "luca", "riso", "riso 80 gr"]]);
    for (const f of FORMATI) expect(genera(doc, f).length).toBeGreaterThan(50);
  });
});
