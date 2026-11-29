import { beforeEach, describe, expect, it, vi } from "vitest";

const crea = vi.hoisted(() => vi.fn());
vi.mock("@anthropic-ai/sdk", () => ({ default: class { messages = { create: crea }; } }));

import { casoComplesso, maxTokenPiano, modello, scelteDaIntestazione, sommaConsumo } from "./modelli";
import { descriviAlimenti, estraiAlimenti, generaPiano, revisionePiano, riassuntoPiano, sostituisciPasto, RispostaTroncata } from "./ia";
import { richiestaSchema } from "./schema";

const risposta = (testo: string, stop = "end_turn") => ({ content: [{ type: "text", text: testo }], stop_reason: stop, usage: { input_tokens: 100, output_tokens: 50 } });
const profilo = { sesso: "uomo", eta: 40, pesoKg: 80, altezzaCm: 180, attivita: "moderata", obiettivo: "mantenere" } as const;
const r = (extra = {}) => richiestaSchema.parse({ profilo, alimentazione: "mediterranea", ...extra });
const obiettivo = { kcal: 2000, proteineG: 100, carboidratiG: 250, grassiG: 70 };
const pasto = { tipo: "pranzo", nome: "Riso", ingredienti: [{ nome: "riso", grammi: 80 }], kcal: 500, proteine: 20, carboidrati: 70, grassi: 15, minuti: 20, costoEuro: 3, procedimento: "Cuoci." };
const piano = { giorni: [{ nome: "Lunedì", pasti: [pasto] }] };

beforeEach(() => crea.mockReset());

describe("modelli per compito", () => {
  it("usa un modello diverso per ogni compito", () => {
    expect(modello("estrazione", {})).toBe("claude-haiku-5-5");
    expect(modello("piano", {})).toBe("claude-sonnet-5-5");
    expect(modello("revisione", {})).toBe("claude-opus-5-5");
  });
  it("si può cambiare da variabili d'ambiente", () => {
    expect(modello("piano", { MANGIAMO_MODEL: "x" })).toBe("x");
    expect(modello("piano", { MANGIAMO_MODEL: "x", MANGIAMO_MODEL_PIANO: "y" })).toBe("y");
    expect(modello("estrazione", { MANGIAMO_MODEL: "x" })).toBe("claude-haiku-5-5");
  });
  it("la scelta dell'utente prevale su ambiente e predefiniti", () => {
    expect(modello("piano", { MANGIAMO_MODEL_PIANO: "y" }, { piano: "claude-opus-5-5" })).toBe("claude-opus-5-5");
    expect(modello("piano", { MANGIAMO_MODEL_PIANO: "y" }, { piano: "modello-inventato" })).toBe("y");
  });
  it("dall'intestazione passano solo modelli ammessi", () => {
    expect(scelteDaIntestazione('{"piano":"claude-haiku-5-5","estrazione":"claude-opus-5-5","revisione":"off"}'))
      .toEqual({ piano: "claude-haiku-5-5", estrazione: "claude-opus-5-5", revisione: "off" });
    expect(scelteDaIntestazione('{"piano":"gpt-9","revisione":"claude-fantasia","x":1}')).toEqual({});
    expect(scelteDaIntestazione("non json")).toEqual({});
    expect(scelteDaIntestazione(null)).toEqual({});
  });
  it("il limite di token cresce con il piano ma ha un tetto sotto la soglia dello streaming", () => {
    expect(maxTokenPiano(1, 3)).toBeLessThan(maxTokenPiano(7, 5));
    expect(maxTokenPiano(7, 5)).toBeLessThanOrEqual(16000);
  });
  it("un piano settimanale pieno e dettagliato ci sta", () => {
    // 7 giorni x 5 pasti, 8 ingredienti con categoria e procedimento lungo: stima prudente a 3 caratteri per token.
    const ingrediente = { nome: "pomodorini ciliegino", grammi: 120, categoria: "verdura" };
    const grande = { tipo: "pranzo", nome: "Pasta integrale con ceci, zucchine e pomodorini", ingredienti: Array(8).fill(ingrediente),
      kcal: 850, proteine: 40, carboidrati: 110, grassi: 28, minuti: 25, costoEuro: 2.6, procedimento: "Cuoci la pasta in acqua salata, salta le verdure con l'olio, unisci i ceci e condisci con il basilico fresco. ".repeat(2) };
    const piano = { giorni: Array(7).fill({ nome: "Lunedì", pasti: Array(5).fill(grande) }) };
    const stimaToken = JSON.stringify(piano).length / 3;
    expect(stimaToken).toBeLessThanOrEqual(maxTokenPiano(7, 5));
  });
  it("la revisione è solo per i casi complessi", () => {
    expect(casoComplesso({ patologie: [] })).toBe(false);
    expect(casoComplesso({ patologie: ["diabete"] })).toBe(false);
    expect(casoComplesso({ patologie: ["diabete", "ipertensione"] })).toBe(true);
    expect(casoComplesso({ patologie: ["insufficienza-renale"] })).toBe(true);
  });
  it("somma i consumi", () => expect(sommaConsumo({ input: 1, output: 2 }, { input: 3, output: 4 })).toEqual({ input: 4, output: 6 }));
});

describe("chiamate all'IA", () => {
  it("estrazione: modello economico e pochi token", async () => {
    crea.mockResolvedValue(risposta('{"alimenti":[{"nome":"uova","quantita":2,"unita":"pz"},{"nome":"yogurt greco","quantita":150,"unita":"g"}]}'));
    const { alimenti, uso } = await estraiAlimenti("due uova e 150 g di yogurt greco", "sk-x");
    expect(crea.mock.calls[0][0]).toMatchObject({ model: "claude-haiku-5-5", max_tokens: 1024 });
    expect(descriviAlimenti(alimenti)).toEqual(["uova 2 pz", "yogurt greco 150 g"]);
    expect(uso).toEqual({ input: 100, output: 50 });
  });
  it("decimali con il punto, così la virgola separa solo le voci", () => {
    expect(descriviAlimenti([{ nome: "latte", quantita: 1.5, unita: "l" }, { nome: "sale", quantita: null, unita: null }])).toEqual(["latte 1.5 l", "sale"]);
  });
  it("revisione: tronca i problemi in eccesso invece di scartare tutto", async () => {
    crea.mockResolvedValue(risposta(JSON.stringify({ problemi: Array(8).fill("x".repeat(400)) })));
    const x = await revisionePiano(r({ patologie: ["diabete", "ipertensione"] }), piano, "sk-x");
    expect(x.problemi).toHaveLength(5);
    expect(x.problemi[0]).toHaveLength(300);
  });
  it("estrazione: tronca il testo in ingresso", async () => {
    crea.mockResolvedValue(risposta('{"alimenti":[]}'));
    await estraiAlimenti("a".repeat(5000), "sk-x");
    expect(crea.mock.calls[0][0].messages[0].content.length).toBe(500);
  });
  it("piano: Sonnet con limite proporzionato ai giorni e ai pasti", async () => {
    crea.mockResolvedValue(risposta(JSON.stringify(piano)));
    await generaPiano(r({ giorni: 7, pastiPerGiorno: ["colazione", "pranzo", "cena"] }), obiettivo, [], "sk-x");
    expect(crea.mock.calls[0][0]).toMatchObject({ model: "claude-sonnet-5-5", max_tokens: maxTokenPiano(7, 3) });
  });
  it("sostituzione di un pasto: Sonnet con limite piccolo", async () => {
    crea.mockResolvedValue(risposta(JSON.stringify(pasto)));
    const x = await sostituisciPasto(r(), obiettivo, pasto, "Lunedì", "sk-x");
    expect(crea.mock.calls[0][0]).toMatchObject({ model: "claude-sonnet-5-5", max_tokens: 1200 });
    expect(x.pasto.nome).toBe("Riso");
  });
  it("revisione: Opus, richiesta compatta (senza procedimenti)", async () => {
    crea.mockResolvedValue(risposta('{"problemi":["Troppo sale nella cena"]}'));
    const x = await revisionePiano(r({ patologie: ["diabete", "ipertensione"] }), piano, "sk-x");
    expect(crea.mock.calls[0][0]).toMatchObject({ model: "claude-opus-5-5", max_tokens: 800 });
    expect(crea.mock.calls[0][0].messages[0].content).not.toContain("Cuoci.");
    expect(x.problemi).toEqual(["Troppo sale nella cena"]);
    expect(riassuntoPiano(piano)).toContain("riso 80g");
  });
  it("una risposta tagliata dal limite di token è un errore esplicito", async () => {
    crea.mockResolvedValue(risposta('{"giorni":[', "max_tokens"));
    await expect(generaPiano(r(), obiettivo, [], "sk-x")).rejects.toBeInstanceOf(RispostaTroncata);
  });
});
