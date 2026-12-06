import { describe, expect, it } from "vitest";
import { GIORNI_SETTIMANA, richiestaSchema, type Piano } from "./schema";
import { aggiungiDaEvitare, citaVoce, pulisciDaEvitare, trovaDaEvitare } from "./da-evitare";
import { analizzaPiano } from "./bilancio";
import { costruisciRichiesta } from "./ia";
import { costruisciCorpo, DATI_INIZIALI } from "./famiglia";

const pasto = (tipo: string, nome: string, ing: string[], manuale?: boolean) => ({ tipo, nome, ingredienti: ing.map((n) => ({ nome: n, grammi: 100 })), kcal: 600, proteine: 30, carboidrati: 70, grassi: 20, minuti: 15, costoEuro: 2, procedimento: "", ...(manuale ? { manuale } : {}) });
const piano = (): Piano => ({ giorni: [{ nome: GIORNI_SETTIMANA[0], pasti: [pasto("pranzo", "Risotto ai funghi", ["riso", "funghi champignon"]), pasto("cena", "Branzino al forno", ["branzino", "patate"]), pasto("cena", "Pesce mio", ["pesce spada"], true)] }] });

describe("alimenti da evitare", () => {
  it("riconosce la voce come parola o inizio di parola, senza accenti né maiuscole", () => {
    expect(citaVoce("Risotto ai funghi", "riso")).toBe(true);
    expect(citaVoce("Frisone", "riso")).toBe(false);
    expect(citaVoce("Perché Così", "perche")).toBe(true);
    expect(citaVoce("qualunque", "")).toBe(false);
  });
  it("trova solo i pasti dell'app, non quelli scritti dall'utente", () => {
    const t = trovaDaEvitare(piano(), ["funghi", "pesce"]);
    expect(t.map((x) => x.voce)).toEqual(["funghi"]);
    expect(trovaDaEvitare(piano(), [])).toEqual([]);
  });
  it("considera anche la categoria dell'ingrediente (pesce, latticini, uova…)", () => {
    const p: Piano = { giorni: [{ nome: "Lunedì", pasti: [{ ...pasto("cena", "Branzino al forno", []), ingredienti: [{ nome: "branzino", grammi: 150, categoria: "pesce" }] }] }] };
    expect(trovaDaEvitare(p, ["pesce"]).map((x) => x.voce)).toEqual(["pesce"]);
    expect(trovaDaEvitare(p, ["carne"])).toEqual([]);
  });
  it("pulisce e aggiunge senza doppioni", () => {
    expect(pulisciDaEvitare([" Pesce ", "pesce", "", 3, "Uova"])).toEqual(["Pesce", "Uova"]);
    expect(aggiungiDaEvitare(["Pesce"], "pesce")).toBeNull();
    expect(aggiungiDaEvitare(["Pesce"], "  ")).toBeNull();
    expect(aggiungiDaEvitare(["Pesce"], "cipolla")).toEqual(["Pesce", "cipolla"]);
  });
  it("entra nella richiesta, nel prompt e nei controlli come avviso grave", () => {
    const corpo = costruisciCorpo({ ...DATI_INIZIALI, daEvitare: ["funghi"], ingredienti: "funghi, riso" });
    expect(corpo.daEvitare).toEqual(["funghi"]);
    expect(corpo.ingredienti).toEqual(["riso"]); // un ingrediente da evitare non può essere «disponibile»
    const r = richiestaSchema.parse(corpo);
    const obiettivo = { kcal: 2000, proteineG: 100, carboidratiG: 250, grassiG: 60 };
    expect(costruisciRichiesta(r, obiettivo)).toContain("NON voglio MAI mangiare: funghi");
    expect(analizzaPiano(piano(), { ...r, giorni: 1, pastiPerGiorno: ["pranzo", "cena"] }, obiettivo).some((a) => a.gravita === "grave" && a.testo.includes("«funghi»"))).toBe(true);
    expect(richiestaSchema.parse({ ...corpo, daEvitare: undefined }).daEvitare).toEqual([]);
  });
});
