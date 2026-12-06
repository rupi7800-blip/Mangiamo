import { describe, expect, it } from "vitest";
import { costruisciDocumento, costruisciFile, genera, FORMATI, nomeFile, type PersonaEsportata } from "./index";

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
  it("tutta la famiglia: un file di piano per persona e un solo file di spesa, in ogni formato", () => {
    for (const formato of FORMATI) {
      const file = costruisciFile({ nomeApp: "Mangiamo", data: d, ambito: "tutto", persone: [persona("Anna"), persona("Luca")], lista, formato });
      expect(file.map((f) => f.nome)).toEqual([`mangiamo-piano-anna-2026-12-05.${formato}`, `mangiamo-piano-luca-2026-12-05.${formato}`, `mangiamo-spesa-famiglia-2026-12-05.${formato}`]);
      expect(file[0].documento.sezioni.map((s) => s.titolo)).toEqual(["Piano di Anna", "Note"]);
      expect(file[1].documento.sezioni.map((s) => s.titolo)).toEqual(["Piano di Luca", "Note"]);
      expect(file[2].documento.sezioni.map((s) => s.titolo)).toEqual(["Lista della spesa", "Note"]);
      for (const f of file) expect(genera(f.documento, formato).length).toBeGreaterThan(50);
    }
  });
  it("solo piano: nessun file di spesa; solo spesa: nessun piano; una persona sola: un file", () => {
    const due = [persona("Anna"), persona("Luca")];
    expect(costruisciFile({ nomeApp: "Mangiamo", data: d, ambito: "piano", persone: due, lista, formato: "txt" })).toHaveLength(2);
    expect(costruisciFile({ nomeApp: "Mangiamo", data: d, ambito: "spesa", persone: due, lista, formato: "txt" })).toHaveLength(1);
    expect(costruisciFile({ nomeApp: "Mangiamo", data: d, ambito: "tutto", persone: [persona("Anna")], lista, formato: "txt" })).toHaveLength(1);
  });
  it("due persone con lo stesso nome non si sovrascrivono", () => {
    const file = costruisciFile({ nomeApp: "Mangiamo", data: d, ambito: "piano", persone: [persona("Anna"), persona("Anna")], formato: "pdf" });
    expect(new Set(file.map((f) => f.nome)).size).toBe(2);
  });
});
