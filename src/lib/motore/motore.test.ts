import { describe, expect, it } from "vitest";
import { richiestaSchema, type Richiesta } from "../schema";
import { analizzaPiano } from "../bilancio";
import { obiettivoDa } from "../calcolo";
import { generaPianoInterno, sostituisciPastoInterno, cibiDellUtente } from "./motore";
import { coperturaAlimenti } from "../copertura";
import { frequenzeRispettate } from "../frequenze";
import { trovaDaEvitare } from "../da-evitare";
import { fuoriStagione } from "../stagione";
import { pastiDaFile } from "../piani-esempio";
import { trovaCibo } from "./cibi";

const base = { profilo: { sesso: "uomo", eta: 40, pesoKg: 78, altezzaCm: 178, attivita: "moderata", obiettivo: "mantenere" }, alimentazione: "mediterranea" };
const rich = (extra: Record<string, unknown> = {}): Richiesta => richiestaSchema.parse({ ...base, ...extra });
const crea = (r: Richiesta, seme = 1) => {
  const { obiettivo, limite } = obiettivoDa(r);
  const g = generaPianoInterno(r, obiettivo, { seme, limiteProteineG: limite });
  return { ...g, obiettivo, limite, avvisi: analizzaPiano(g.piano, r, obiettivo, limite) };
};
const gravi = (a: { gravita: string; testo: string }[]) => a.filter((x) => x.gravita !== "info").map((x) => `${x.gravita}: ${x.testo}`);
const tuttiIPasti = (p: { giorni: { pasti: { nome: string }[] }[] }) => p.giorni.flatMap((g) => g.pasti);

describe("motore interno", () => {
  it("riconosce gli alimenti scritti dall'utente", () => {
    expect(trovaCibo("PORRI")?.nome).toBe("porri");
    expect(trovaCibo("RADICCHIO DI TREVISO")?.nome).toBe("radicchio");
    expect(trovaCibo("CICORIA PALLA ROSSA DI CHIOGGIA")?.nome).toBe("cicoria");
    expect(trovaCibo("FINOCCHI (fino ad esaurimento scorte)")?.nome).toBe("finocchi");
    expect(trovaCibo("CAVOLO CAPPUCCIO ROSSO E VERDE")?.nome).toBe("cavolo cappuccio");
    expect(trovaCibo("pollo")?.nome).toBe("petto di pollo");
  });
  it("produce piani completi, senza avvisi, con pasti tutti diversi", () => {
    for (let seme = 1; seme <= 8; seme++) {
      const x = crea(rich(), seme);
      expect(x.piano.giorni).toHaveLength(7);
      expect(gravi(x.avvisi)).toEqual([]);
      const nomi = tuttiIPasti(x.piano).map((p) => p.nome.toLowerCase());
      expect(new Set(nomi).size).toBe(nomi.length);
    }
  });
  it("usa davvero gli alimenti delle liste dell'utente (porri, radicchio, cicoria…)", () => {
    const lista = ["PORRI", "RADICCHIO DI TREVISO", "CICORIA PALLA ROSSA DI CHIOGGIA", "FINOCCHI (fino ad esaurimento scorte)", "CAVOLO CAPPUCCIO ROSSO E VERDE", "broccoli", "spinaci", "cavolfiore"];
    for (const priorita of ["miei", "ia"]) {
      const r = rich({ priorita, archivioAlimenti: lista.map((nome) => ({ nome, stagioni: [] })) });
      for (let seme = 1; seme <= 5; seme++) {
        const x = crea(r, seme);
        const c = coperturaAlimenti(x.piano, lista.map((n) => trovaCibo(n)?.nome ?? n));
        expect(c.nonUsati, `seme ${seme}, priorità ${priorita}`).toEqual([]);
      }
    }
  });
  it("non mette mai lo stesso ingrediente in 3 giorni di fila", () => {
    const x = crea(rich({ ingredienti: ["spinaci", "broccoli"] }), 4);
    expect(x.avvisi.filter((a) => a.testo.includes("giorni di fila"))).toEqual([]);
  });
  it("rispetta ciò che l'utente non vuole mangiare", () => {
    const r = rich({ daEvitare: ["pesce", "carne di maiale", "uova", "funghi"] });
    for (let seme = 1; seme <= 5; seme++) expect(trovaDaEvitare(crea(r, seme).piano, r.daEvitare)).toEqual([]);
  });
  it("rispetta le diete e le patologie", () => {
    const veg = crea(rich({ alimentazione: "vegana" }), 2).piano;
    expect(JSON.stringify(veg)).not.toMatch(/pollo|manzo|salmone|uova|mozzarella|ricotta|latte"|yogurt bianco/);
    const celi = crea(rich({ patologie: ["celiachia"] }), 2).piano;
    expect(JSON.stringify(celi)).not.toMatch(/pasta di semola|pasta integrale|farro|orzo|couscous|fette biscottate|avena/);
    const lat = crea(rich({ patologie: ["intolleranza-lattosio"] }), 2).piano;
    expect(JSON.stringify(lat)).not.toMatch(/mozzarella|ricotta|latte parzialmente|yogurt bianco|yogurt greco|feta/);
  });
  it("garantisce le frequenze obbligatorie", () => {
    const r = rich({ frequenze: [{ alimento: "pesce", volteSettimana: 3 }, { alimento: "legumi", volteSettimana: 2 }, { alimento: "uova", volteSettimana: 0 }], frequenzeTassative: true });
    for (let seme = 1; seme <= 6; seme++) {
      const x = crea(r, seme);
      expect(frequenzeRispettate(x.piano, r.frequenze, r.giorni), `seme ${seme}: ${gravi(x.avvisi).join(" | ")}`).toBe(true);
    }
  });
  it("sceglie solo prodotti di stagione quando serve", () => {
    const r = rich({ soloStagione: true, stagione: "inverno", zona: "nord" });
    for (let seme = 1; seme <= 4; seme++) expect(fuoriStagione(crea(r, seme).piano, r)).toEqual([]);
  });
  it("riprende i piatti dei file dell'utente", () => {
    const piatti = [
      { pasto: "pranzo", nome: "Pasta e ceci", ingredienti: ["pasta", "ceci", "rosmarino"] },
      { pasto: "pranzo", nome: "Risotto ai funghi", ingredienti: ["riso", "funghi", "parmigiano"] },
      { pasto: "cena", nome: "Pollo e patate", ingredienti: ["pollo", "patate"] },
      { pasto: "cena", nome: "Frittata di zucchine", ingredienti: ["uova", "zucchine"] },
      { pasto: "colazione", nome: "Latte con cereali", ingredienti: ["latte", "corn flakes"] },
    ];
    const r = rich({ priorita: "miei", pianiEsempio: [{ nome: "Il mio piano", testo: "x", piatti }] });
    const x = crea(r, 3);
    const d = pastiDaFile(x.piano, r.pianiEsempio);
    expect(d.usati).toBeGreaterThanOrEqual(4);
    expect(gravi(x.avvisi)).toEqual([]);
  });
  it("cambia un pasto senza ripetere nulla", () => {
    const r = rich();
    const { obiettivo } = obiettivoDa(r);
    const x = crea(r, 5);
    const nuovo = sostituisciPastoInterno(r, obiettivo, x.piano, 2, 1, { seme: 9 });
    expect(nuovo).not.toBeNull();
    expect(nuovo!.giorni[2].pasti[1].nome).not.toBe(x.piano.giorni[2].pasti[1].nome);
    expect(nuovo!.giorni[2].pasti).toHaveLength(x.piano.giorni[2].pasti.length);
  });
  it("segnala gli alimenti che non sa usare", () => {
    expect(cibiDellUtente({ archivioAlimenti: [{ nome: "detersivo", stagioni: [] }], ingredienti: ["porri"] }).sconosciuti).toEqual(["detersivo"]);
  });
});
