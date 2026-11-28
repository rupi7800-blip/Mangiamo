import { describe, expect, it } from "vitest";
import { calcolaMacro, fabbisognoKcal, metabolismoBasale } from "./nutrition";
import { analizzaPiano } from "./bilancio";
import { limiteProteineG, ripartizioneFinale } from "./profili";
import { estraiPiano, risolviChiave, ChiaveMancante, ChiaveNonValida } from "./ia";
import { richiestaSchema } from "./schema";

const profilo = { sesso: "uomo", eta: 40, pesoKg: 80, altezzaCm: 180, attivita: "moderata", obiettivo: "mantenere" } as const;
const r = richiestaSchema.parse({ profilo, alimentazione: "mediterranea", giorni: 1, frequenze: [{ alimento: "pesce", volteSettimana: 7 }] });
const pasto = (kcal: number, nome = "riso", proteine = 30, carboidrati = 60, grassi = 20) => ({
  tipo: "pranzo", nome, ingredienti: [{ nome, grammi: 100 }], kcal, proteine, carboidrati, grassi,
  minuti: 20, costoEuro: 4, procedimento: "",
});

describe("nutrizione", () => {
  it("calcola il metabolismo basale (Mifflin-St Jeor)", () => expect(metabolismoBasale(profilo)).toBe(1730));
  it("applica il fattore di attività", () => expect(fabbisognoKcal(profilo)).toBe(2682));
  it("ripartisce i macro", () => {
    const m = calcolaMacro(2000, [0.2, 0.5, 0.3]);
    expect(m).toEqual({ kcal: 2000, proteineG: 100, carboidratiG: 250, grassiG: 67 });
  });
  it("la patologia prevale sull'alimentazione, ma non sulla chetogenica", () => {
    expect(ripartizioneFinale({ alimentazione: "mediterranea", patologie: ["diabete"] })[1]).toBe(0.4);
    expect(ripartizioneFinale({ alimentazione: "chetogenica", patologie: ["diabete"] })[1]).toBe(0.05);
  });
  it("limite proteine per insufficienza renale", () =>
    expect(limiteProteineG({ patologie: ["insufficienza-renale"], profilo })).toBe(64));
});

describe("bilancio", () => {
  const obiettivo = { kcal: 2760, proteineG: 120, carboidratiG: 300, grassiG: 120 };
  const tre = (nome: string) => [0, 1, 2].map(() => pasto(920, nome, 40, 100, 40));
  it("nessun avviso grave se il piano è in linea", () => {
    const a = analizzaPiano({ giorni: [{ nome: "Lun", pasti: tre("pesce") }] }, r, obiettivo);
    expect(a.filter((x) => x.gravita !== "info")).toEqual([]);
  });
  it("segnala calorie sotto il metabolismo basale e frequenze mancanti", () => {
    const a = analizzaPiano({ giorni: [{ nome: "Lun", pasti: [pasto(500)] }] }, r, obiettivo);
    expect(a.some((x) => x.gravita === "grave")).toBe(true);
    expect(a.some((x) => x.testo.includes("pesce"))).toBe(true);
  });
});

describe("IA", () => {
  it("estrae il JSON anche con testo attorno", () => {
    const json = JSON.stringify({ giorni: [{ nome: "Lun", pasti: [pasto(500)] }] });
    expect(estraiPiano("Ecco:\n" + json + "\nFine").giorni).toHaveLength(1);
  });
  it("rifiuta risposte senza JSON", () => expect(() => estraiPiano("ciao")).toThrow());
});

import { listaSpesa, sostituisciPastoNelPiano } from "./spesa";
describe("spesa", () => {
  const piano = { giorni: [
    { nome: "Lun", pasti: [pasto(500, "Riso"), pasto(500, "pesce")] },
    { nome: "Mar", pasti: [pasto(500, " riso ")] },
  ] };
  it("somma gli ingredienti ignorando maiuscole e spazi", () => {
    const v = listaSpesa(piano);
    expect(v.find((x) => x.nome === "riso")?.grammi).toBe(200);
  });
  it("mette in fondo ciò che è già disponibile", () => {
    const v = listaSpesa(piano, ["riso"]);
    expect(v[0].nome).toBe("pesce");
    expect(v[1].giaDisponibile).toBe(true);
  });
  it("sostituisce un pasto senza toccare l'originale", () => {
    const nuovo = pasto(300, "zuppa");
    const p = sostituisciPastoNelPiano(piano, 0, 1, nuovo);
    expect(p.giorni[0].pasti[1].nome).toBe("zuppa");
    expect(piano.giorni[0].pasti[1].nome).toBe("pesce");
    expect(() => sostituisciPastoNelPiano(piano, 5, 0, nuovo)).toThrow();
  });
});

describe("chiave IA", () => {
  it("quella dell'utente prevale su quella del server", () => expect(risolviChiave(" sk-utente ", "sk-server")).toBe("sk-utente"));
  it("usa quella del server se l'utente non la dà", () => expect(risolviChiave("", "sk-server")).toBe("sk-server"));
  it("errore se manca o è malformata", () => {
    expect(() => risolviChiave("", "")).toThrow(ChiaveMancante);
    expect(() => risolviChiave("sk con spazi", "")).toThrow(ChiaveNonValida);
  });
});
