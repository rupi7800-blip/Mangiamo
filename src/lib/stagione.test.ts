import { describe, expect, it } from "vitest";
import { fuoriStagione, prodottiDiStagione, regolaStagione, stagioneCorrente } from "./stagione";
import { costruisciCorpo, DATI_INIZIALI } from "./famiglia";
import { richiestaSchema, type Piano } from "./schema";
import { costruisciRichiesta } from "./ia";

const piano = (...ing: string[]): Piano => ({
  giorni: [{ nome: "Lunedì", pasti: [{ tipo: "pranzo", nome: "Piatto", ingredienti: ing.map((nome) => ({ nome, grammi: 100 })), kcal: 500, proteine: 20, carboidrati: 60, grassi: 15, minuti: 20, costoEuro: 3, procedimento: "" }] }],
});

describe("stagione e zona", () => {
  it("riconosce la stagione dalla data", () => {
    expect(stagioneCorrente(new Date(2026, 0, 10))).toBe("inverno");
    expect(stagioneCorrente(new Date(2026, 3, 10))).toBe("primavera");
    expect(stagioneCorrente(new Date(2026, 6, 10))).toBe("estate");
    expect(stagioneCorrente(new Date(2026, 9, 10))).toBe("autunno");
    expect(stagioneCorrente(new Date(2026, 11, 5))).toBe("inverno");
  });

  it("elenca la verdura di stagione e il Sud anticipa i pomodori", () => {
    expect(prodottiDiStagione("inverno").verdura).toContain("broccoli");
    expect(prodottiDiStagione("inverno").verdura).not.toContain("pomodori");
    expect(prodottiDiStagione("primavera").verdura).not.toContain("pomodori");
    expect(prodottiDiStagione("primavera", "sud-isole").verdura).toContain("pomodori");
  });

  it("segnala solo i prodotti freschi fuori stagione, solo con la spunta", () => {
    const p = piano("pomodori freschi", "pomodori pelati", "broccoli", "riso");
    expect(fuoriStagione(p, { soloStagione: true, stagione: "inverno" }).map((x) => x.prodotto)).toEqual(["pomodori"]);
    expect(fuoriStagione(p, { soloStagione: false, stagione: "inverno" })).toEqual([]);
    expect(fuoriStagione(p, { soloStagione: true, stagione: "estate" }).map((x) => x.prodotto)).toEqual(["broccoli"]);
  });

  it("la regola per l'IA c'è solo con la spunta e cita stagione e zona", () => {
    expect(regolaStagione({ soloStagione: false, stagione: "estate" })).toBe("");
    const t = regolaStagione({ soloStagione: true, stagione: "estate", zona: "nord" });
    expect(t).toContain("estate");
    expect(t).toContain("Nord Italia");
    expect(t).toContain("zucchine");
  });

  it("il modulo manda stagione e zona solo con la spunta, e l'IA riceve la regola", () => {
    expect(costruisciCorpo(DATI_INIZIALI)).not.toHaveProperty("soloStagione");
    const corpo = costruisciCorpo({ ...DATI_INIZIALI, soloStagione: true, stagione: "autunno", zona: "centro" });
    expect(corpo).toMatchObject({ soloStagione: true, stagione: "autunno", zona: "centro" });
    const sc = costruisciCorpo({ ...DATI_INIZIALI, soloStagione: true });
    expect((sc as any).stagione).toBe(stagioneCorrente());
    const r = richiestaSchema.parse(corpo);
    expect(costruisciRichiesta(r, { kcal: 2000, proteineG: 100, carboidratiG: 250, grassiG: 70 })).toContain("PRODOTTI DI STAGIONE");
  });
});
