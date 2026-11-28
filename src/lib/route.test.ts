import { beforeEach, describe, expect, it, vi } from "vitest";

const crea = vi.hoisted(() => vi.fn());
vi.mock("@anthropic-ai/sdk", () => ({ default: class { messages = { create: crea }; } }));

import { POST } from "@/app/api/piano/route";
import { POST as ESTRAI } from "@/app/api/estrai/route";

const pasto = (tipo: string) => ({ tipo, nome: "Piatto", ingredienti: [{ nome: "riso", grammi: 80 }], kcal: 920, proteine: 40, carboidrati: 100, grassi: 40, minuti: 20, costoEuro: 3, procedimento: "Cuoci." });
const piano = { giorni: [{ nome: "Lunedì", pasti: [pasto("colazione"), pasto("pranzo"), pasto("cena")] }] };
const ok = (testo: string) => ({ content: [{ type: "text", text: testo }], stop_reason: "end_turn", usage: { input_tokens: 1000, output_tokens: 200 } });
const profilo = { sesso: "uomo", eta: 40, pesoKg: 80, altezzaCm: 180, attivita: "moderata", obiettivo: "mantenere" };
const chiama = (corpo: object, chiave = "sk-x") => POST(new Request("http://x/api/piano", { method: "POST", headers: { "x-chiave-ia": chiave }, body: JSON.stringify(corpo) }));
const modelliUsati = () => crea.mock.calls.map((c) => c[0].model as string);

beforeEach(() => {
  crea.mockReset();
  crea.mockImplementation(async (o: { model: string }) =>
    ok(o.model === "claude-opus-5-5" ? '{"problemi":["Sale elevato nel pranzo"]}' : JSON.stringify(piano)));
});

describe("API piano", () => {
  const base = { profilo, alimentazione: "mediterranea", giorni: 1, kcalManuali: 2760 };

  it("caso semplice: mai Opus", async () => {
    const res = await chiama({ ...base, patologie: ["diabete"] });
    expect(res.status).toBe(200);
    expect(modelliUsati()).not.toContain("claude-opus-5-5");
    expect(modelliUsati().every((m) => m === "claude-sonnet-5-5")).toBe(true);
  });

  it("caso complesso: una revisione Opus, con le note tra gli avvisi e i token sommati", async () => {
    const res = await chiama({ ...base, patologie: ["diabete", "ipertensione"] });
    const dati = await res.json();
    expect(modelliUsati().filter((m) => m === "claude-opus-5-5")).toHaveLength(1);
    expect(dati.avvisi.some((a: { testo: string }) => a.testo === "Revisione: Sale elevato nel pranzo")).toBe(true);
    expect(dati.consumo).toEqual({ input: 1000 * crea.mock.calls.length, output: 200 * crea.mock.calls.length });
    expect(dati.modelli.revisione).toBe("claude-opus-5-5");
  });

  it("se la revisione fallisce, il piano resta e l'utente è avvisato", async () => {
    crea.mockImplementation(async (o: { model: string }) => {
      if (o.model === "claude-opus-5-5") throw new Error("rete");
      return ok(JSON.stringify(piano));
    });
    const res = await chiama({ ...base, patologie: ["insufficienza-renale"] });
    const dati = await res.json();
    expect(res.status).toBe(200);
    expect(dati.avvisi.some((a: { testo: string }) => a.testo.includes("revisione finale non è stata possibile"))).toBe(true);
    expect(dati.modelli.revisione).toBeUndefined();
  });

  it("senza chiave risponde 401 e non chiama l'IA", async () => {
    delete process.env.ANTHROPIC_API_KEY;
    const res = await chiama({ ...base, patologie: [] }, "");
    expect(res.status).toBe(401);
    expect(crea).not.toHaveBeenCalled();
  });
});

describe("API estrai", () => {
  it("rifiuta testi vuoti o troppo lunghi", async () => {
    for (const testo of ["", "a".repeat(501)]) {
      const res = await ESTRAI(new Request("http://x", { method: "POST", headers: { "x-chiave-ia": "sk-x" }, body: JSON.stringify({ testo }) }));
      expect(res.status).toBe(400);
    }
    expect(crea).not.toHaveBeenCalled();
  });
  it("restituisce gli alimenti letti con il modello economico", async () => {
    crea.mockResolvedValue(ok('{"alimenti":[{"nome":"uova","quantita":2,"unita":"pz"}]}'));
    const res = await ESTRAI(new Request("http://x", { method: "POST", headers: { "x-chiave-ia": "sk-x" }, body: JSON.stringify({ testo: "due uova" }) }));
    const dati = await res.json();
    expect(dati.ingredienti).toEqual(["uova 2 pz"]);
    expect(modelliUsati()).toEqual(["claude-haiku-5-5"]);
  });
});
