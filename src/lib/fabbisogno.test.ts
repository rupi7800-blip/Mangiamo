import { describe, expect, it } from "vitest";
import { riepilogoFabbisogno } from "./fabbisogno";
import { DATI_INIZIALI, type Dati } from "./famiglia";

const base: Dati = { ...DATI_INIZIALI, sesso: "uomo", eta: "40", peso: "80", altezza: "180", attivita: "moderata", obiettivo: "mantenere" };
const kcal = (d: Partial<Dati>) => riepilogoFabbisogno({ ...base, ...d })!.obiettivo.kcal;

describe("fabbisogno calcolato dai dati", () => {
  it("cambia con il sesso", () => {
    expect(kcal({ sesso: "donna" })).toBeLessThan(kcal({ sesso: "uomo" }));
    // Mifflin-St Jeor: la differenza di base è 166 kcal; con attività moderata (x1,55)
    expect(kcal({ sesso: "uomo" }) - kcal({ sesso: "donna" })).toBe(Math.round(1730 * 1.55) - Math.round(1564 * 1.55));
  });
  it("cambia con età, peso, altezza, attività e obiettivo", () => {
    expect(kcal({ eta: "60" })).toBeLessThan(kcal({}));
    expect(kcal({ peso: "100" })).toBeGreaterThan(kcal({}));
    expect(kcal({ altezza: "190" })).toBeGreaterThan(kcal({}));
    expect(kcal({ attivita: "intensa" })).toBeGreaterThan(kcal({ attivita: "sedentario" }));
    expect(kcal({ obiettivo: "dimagrire" })).toBeLessThan(kcal({ obiettivo: "mantenere" }));
    expect(kcal({ obiettivo: "aumentare" })).toBeGreaterThan(kcal({ obiettivo: "mantenere" }));
  });
  it("le calorie scelte a mano prevalgono", () => {
    const r = riepilogoFabbisogno({ ...base, kcal: "1800" })!;
    expect(r.obiettivo.kcal).toBe(1800);
    expect(r.automatico).toBe(false);
  });
  it("i macro dipendono dall'alimentazione e dalle patologie", () => {
    const med = riepilogoFabbisogno(base)!.obiettivo, keto = riepilogoFabbisogno({ ...base, alimentazione: "chetogenica" })!.obiettivo;
    expect(keto.carboidratiG).toBeLessThan(med.carboidratiG);
    expect(keto.grassiG).toBeGreaterThan(med.grassiG);
    expect(riepilogoFabbisogno({ ...base, patologie: ["diabete"] })!.obiettivo.carboidratiG).toBeLessThan(med.carboidratiG);
    expect(riepilogoFabbisogno({ ...base, patologie: ["insufficienza-renale"] })!.limiteProteineG).toBe(64);
  });
  it("dati incompleti: nessun riepilogo", () => {
    expect(riepilogoFabbisogno({ ...base, peso: "" })).toBeNull();
    expect(riepilogoFabbisogno({ ...base, eta: "abc" })).toBeNull();
  });
});
