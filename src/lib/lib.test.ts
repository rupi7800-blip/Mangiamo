import { describe, expect, it } from "vitest";
import { calcolaMacro, fabbisognoKcal, metabolismoBasale } from "./nutrition";
import { analizzaPiano } from "./bilancio";
import { limiteProteineG, ripartizioneFinale } from "./profili";
import { costruisciRichiesta, estraiPiano, risolviChiave, ChiaveMancante, ChiaveNonValida } from "./ia";
import { GIORNI_SETTIMANA, richiestaSchema } from "./schema";
const settimana = (pasti: ReturnType<typeof pasto>[]) => ({ giorni: GIORNI_SETTIMANA.map((nome) => ({ nome, pasti })) });

const profilo = { sesso: "uomo", eta: 40, pesoKg: 80, altezzaCm: 180, attivita: "moderata", obiettivo: "mantenere" } as const;
const r = richiestaSchema.parse({ profilo, alimentazione: "mediterranea", frequenze: [{ alimento: "pesce", volteSettimana: 7 }] });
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
  // un solo alimento del gruppo per giorno: l'alimento sta nella cena, colazione e pranzo hanno cibi diversi
  const tre = (nome: string) => ["colazione", "pranzo", "cena"].map((tipo) => ({ ...pasto(920, nome, 40, 100, 40), tipo, ingredienti: [{ nome: tipo === "cena" ? nome : tipo === "pranzo" ? "mela" : "avena", grammi: 100 }] }));
  it("nessun avviso grave se il piano è in linea", () => {
    // ogni giorno ha pasti diversi (regola «mai lo stesso pasto nella settimana»)
    const piano = { giorni: GIORNI_SETTIMANA.map((nome, i) => ({ nome, pasti: tre("pesce").map((p) => ({ ...p, nome: `${p.nome} ${p.tipo} ${i}`, ingredienti: [...p.ingredienti.map((x) => ({ ...x, nome: i % 2 ? x.nome : `${x.nome} ${i}` })), { nome: `contorno ${i}`, grammi: 50 }] })) })) };
    const a = analizzaPiano(piano, r, obiettivo);
    expect(a.filter((x) => x.gravita !== "info")).toEqual([]);
  });
  it("segnala calorie sotto il metabolismo basale e frequenze mancanti", () => {
    const a = analizzaPiano(settimana([pasto(500)]), r, obiettivo);
    expect(a.some((x) => x.gravita === "grave")).toBe(true);
    expect(a.some((x) => x.testo.includes("pesce"))).toBe(true);
  });
});

describe("numero di giorni del piano", () => {
  const obiettivo = { kcal: 2760, proteineG: 120, carboidratiG: 300, grassiG: 120 };
  const tre = ["colazione", "pranzo", "cena"].map((tipo) => ({ ...pasto(920, "pesce", 40, 100, 40), tipo }));
  const piano = (n: number) => ({ giorni: GIORNI_SETTIMANA.slice(0, n).map((nome) => ({ nome, pasti: tre })) });
  const conGiorni = (n: number) => richiestaSchema.parse({ profilo, alimentazione: "mediterranea", giorni: n });

  it("si può scegliere da 1 a 7 giorni; senza scelta sono 7", () => {
    for (let n = 1; n <= 7; n++) expect(conGiorni(n).giorni).toBe(n);
    expect(r.giorni).toBe(7);
    expect(richiestaSchema.safeParse({ profilo, alimentazione: "mediterranea", giorni: 0 }).success).toBe(false);
    expect(richiestaSchema.safeParse({ profilo, alimentazione: "mediterranea", giorni: 8 }).success).toBe(false);
  });
  it("il modulo manda sempre un numero valido, anche con valori strani", () => {
    expect(giorniValidi("3")).toBe(3);
    expect(giorniValidi("12")).toBe(7);
    expect(giorniValidi("0")).toBe(7);
    expect(giorniValidi("")).toBe(7);
    expect(giorniValidi("abc")).toBe(7);
    expect(giorniValidi("2.6")).toBe(3);
    for (const g of ["1", "2", "3", "4", "5", "6", "7", "", "99"]) {
      expect(richiestaSchema.safeParse(costruisciCorpo({ ...DATI_INIZIALI, giorni: g })).success).toBe(true);
    }
    expect(costruisciCorpo({ ...DATI_INIZIALI, giorni: "4" }).giorni).toBe(4);
  });
  it("il piano deve avere esattamente i giorni scelti", () => {
    for (let n = 1; n <= 7; n++) {
      expect(analizzaPiano(piano(n), conGiorni(n), obiettivo).some((x) => x.testo.includes("giorni invece di"))).toBe(false);
    }
    const a = analizzaPiano(piano(3), conGiorni(5), obiettivo);
    expect(a.some((x) => x.gravita === "grave" && x.testo.includes("3 giorni invece di 5"))).toBe(true);
    const b = analizzaPiano(piano(7), conGiorni(2), obiettivo);
    expect(b.some((x) => x.gravita === "grave" && x.testo.includes("7 giorni invece di 2"))).toBe(true);
  });
  it("il prompt chiede il numero di giorni e i loro nomi", () => {
    expect(costruisciRichiesta(conGiorni(3), obiettivo)).toContain("3 giorni (Lunedì, Martedì, Mercoledì)");
    expect(costruisciRichiesta(conGiorni(1), obiettivo)).toContain("1 giorno (Lunedì)");
    expect(costruisciRichiesta(conGiorni(7), obiettivo)).toContain("settimanale completo");
  });
});

describe("spuntino e merenda", () => {
  const obiettivo = { kcal: 2760, proteineG: 120, carboidratiG: 300, grassiG: 120 };
  const cinque = ["colazione", "spuntino", "pranzo", "merenda", "cena"];
  const conPasti = (pastiPerGiorno: string[]) => richiestaSchema.parse({ profilo, alimentazione: "mediterranea", pastiPerGiorno });
  const giornata = (tipi: string[], kcal: number) => tipi.map((tipo) => ({ ...pasto(kcal, "x", 30, 60, 20), tipo }));
  const piano = (tipi: string[], kcal: number) => settimana(giornata(tipi, kcal));

  it("la richiesta accetta tutti e cinque i pasti, il modulo li manda nell'ordine della giornata", () => {
    expect(conPasti(cinque).pastiPerGiorno).toEqual(cinque);
    const c = costruisciCorpo({ ...DATI_INIZIALI, pasti: ["cena", "merenda", "colazione", "spuntino", "pranzo"] });
    expect(c.pastiPerGiorno).toEqual(cinque);
    expect(richiestaSchema.safeParse(c).success).toBe(true);
    expect(costruisciCorpo({ ...DATI_INIZIALI, pasti: ["merenda", "colazione"] }).pastiPerGiorno).toEqual(["colazione", "merenda"]);
  });
  it("le calorie indicative per pasto sommano al totale, con spuntino e merenda più piccoli", () => {
    const k = kcalPerPasto(2000, cinque);
    expect(Object.values(k).reduce((a, b) => a + b, 0)).toBeGreaterThanOrEqual(1998);
    expect(Object.values(k).reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(2002);
    expect(k.spuntino).toBeLessThan(k.pranzo / 2);
    expect(k.merenda).toBeLessThan(k.colazione / 2);
    expect(kcalPerPasto(1800, ["pranzo"])).toEqual({ pranzo: 1800 });
    expect(kcalPerPasto(2400, ["colazione", "pranzo", "cena"]).pranzo).toBeGreaterThan(kcalPerPasto(2400, cinque).pranzo);
  });
  it("il prompt elenca i pasti in ordine e le calorie di ciascuno", () => {
    const t = costruisciRichiesta(conPasti(cinque), obiettivo);
    expect(t).toContain("colazione, spuntino, pranzo, merenda, cena");
    expect(t).toMatch(/spuntino circa \d+ kcal/);
    expect(t).toMatch(/merenda circa \d+ kcal/);
  });
  it("segnala i pasti mancanti o in più, giorno per giorno", () => {
    const r5 = conPasti(cinque);
    const ok = analizzaPiano(piano(cinque, 552), r5, obiettivo);
    expect(ok.some((x) => x.testo.includes("mancano") || x.testo.includes("non richiesti"))).toBe(false);
    const senzaSnack = analizzaPiano(piano(["colazione", "pranzo", "cena"], 920), r5, obiettivo);
    expect(senzaSnack.some((x) => x.testo === "Lunedì: mancano spuntino, merenda.")).toBe(true);
    expect(senzaSnack.filter((x) => x.testo.includes("mancano"))).toHaveLength(7);
    const inPiu = analizzaPiano(piano(cinque, 552), conPasti(["colazione", "pranzo", "cena"]), obiettivo);
    expect(inPiu.some((x) => x.testo === "Lunedì: pasti non richiesti (spuntino, merenda).")).toBe(true);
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
  it("riconosce come già in casa un ingrediente scritto con quantità", () => {
    const v = listaSpesa(piano, ["riso 200 g", "pesce 1.5 kg"]);
    expect(v.every((x) => x.giaDisponibile)).toBe(true);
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

import { costruisciCorpo, DATI_INIZIALI, giorniValidi, leggiFamiglia, membriDelNucleo, nuovoMembro, unisciSpesa } from "./famiglia";
import { kcalPerPasto } from "./nutrition";
describe("famiglia", () => {
  it("il modulo di partenza produce una richiesta valida", () => {
    expect(richiestaSchema.safeParse(costruisciCorpo(DATI_INIZIALI)).success).toBe(true);
  });
  it("interpreta virgola decimale, ingredienti e frequenze", () => {
    const c = costruisciCorpo({ ...DATI_INIZIALI, peso: "72,5", ingredienti: "riso, ceci", frequenze: "pesce:3, legumi:4" });
    expect(c.profilo.pesoKg).toBe(72.5);
    expect(c.ingredienti).toEqual(["riso", "ceci"]);
    expect(c.frequenze).toEqual([{ alimento: "pesce", volteSettimana: 3 }, { alimento: "legumi", volteSettimana: 4 }]);
  });
  it("unisce le spese sommando i grammi", () => {
    const u = unisciSpesa([
      [{ nome: "riso", grammi: 100, giaDisponibile: true }, { nome: "pesce", grammi: 200, giaDisponibile: false }],
      [{ nome: "riso", grammi: 150, giaDisponibile: false }],
    ]);
    expect(u.find((x) => x.nome === "riso")).toEqual({ nome: "riso", grammi: 250, giaDisponibile: false });
    expect(u).toHaveLength(2);
  });
  it("i membri nuovi non condividono le liste", () => {
    const a = nuovoMembro("Anna"), b = nuovoMembro("Luca");
    a.dati.patologie.push("diabete");
    expect(b.dati.patologie).toEqual([]);
    expect(a.id).not.toBe(b.id);
  });
  it("nucleo: di partenza sono incluse tutte le persone; chi è escluso dalla selezione non fa parte di piano e spesa", () => {
    const a = nuovoMembro("Anna"), b = nuovoMembro("Luca"), c = nuovoMembro("Sara");
    expect(a.dati.incluso).toBe(true);
    expect(membriDelNucleo([a, b, c]).map((m) => m.nome)).toEqual(["Anna", "Luca", "Sara"]);
    const senzaLuca = [a, { ...b, dati: { ...b.dati, incluso: false } }, c];
    expect(membriDelNucleo(senzaLuca).map((m) => m.nome)).toEqual(["Anna", "Sara"]);
    expect(membriDelNucleo(senzaLuca.map((m) => ({ ...m, dati: { ...m.dati, incluso: false } })))).toEqual([]);
  });
  it("la selezione si salva e si rilegge; i dati vecchi senza il campo includono tutti", () => {
    const a = nuovoMembro("Anna"), b = { ...nuovoMembro("Luca") };
    b.dati = { ...b.dati, incluso: false };
    const l = leggiFamiglia(JSON.stringify({ membri: [a, b], attivo: a.id }));
    expect(l?.membri.map((m) => m.dati.incluso)).toEqual([true, false]);
    const vecchio = JSON.parse(JSON.stringify(a)); delete vecchio.dati.incluso;
    expect(leggiFamiglia(JSON.stringify({ membri: [vecchio], attivo: a.id }))?.membri[0].dati.incluso).toBe(true);
  });
  it("la selezione non entra nella richiesta al server", () => {
    expect(costruisciCorpo({ ...DATI_INIZIALI, incluso: false })).not.toHaveProperty("incluso");
  });
  it("la spesa della famiglia somma solo le persone incluse", () => {
    const voci = [[{ nome: "riso", grammi: 100, giaDisponibile: false }], [{ nome: "riso", grammi: 200, giaDisponibile: false }], [{ nome: "riso", grammi: 400, giaDisponibile: false }]];
    const persone = [nuovoMembro("A"), { ...nuovoMembro("B"), dati: { ...DATI_INIZIALI, incluso: false } }, nuovoMembro("C")];
    const scelte = voci.filter((_, i) => persone[i].dati.incluso !== false);
    expect(unisciSpesa(scelte)[0].grammi).toBe(500);
  });
  it("scarta dati salvati rovinati", () => {
    expect(leggiFamiglia("non json")).toBeNull();
    expect(leggiFamiglia('{"membri":[]}')).toBeNull();
    const m = nuovoMembro("Anna");
    const l = leggiFamiglia(JSON.stringify({ membri: [m], attivo: "altro" }));
    expect(l?.attivo).toBe(m.id);
  });
});

describe("frequenze per categoria", () => {
  it("riconosce 'pesce' anche se l'ingrediente è 'branzino'", () => {
    const pasto3 = { ...pasto(920, "branzino", 40, 100, 40), ingredienti: [{ nome: "branzino", grammi: 200, categoria: "pesce" }] };
    const piano = settimana(["colazione", "pranzo", "cena"].map((tipo) => ({ ...pasto3, tipo, ingredienti: tipo === "cena" ? pasto3.ingredienti : [{ nome: tipo === "pranzo" ? "mela" : "avena", grammi: 100 }] })));
    const a = analizzaPiano(piano, r, { kcal: 2760, proteineG: 120, carboidratiG: 300, grassiG: 120 });
    expect(a.some((x) => x.testo.includes("pesce"))).toBe(false);
  });
});

describe("budget, tempo e frequenze", () => {
  const obiettivo = { kcal: 2760, proteineG: 120, carboidratiG: 300, grassiG: 120 };
  const tipi = ["colazione", "pranzo", "cena"];
  const settimanaCosto = (costo: number, minuti = 20) => settimana(tipi.map((tipo) => ({ ...pasto(920, "x", 40, 100, 40), tipo, costoEuro: costo, minuti })));
  const conBudget = (b: number | undefined, minutiPerPasto = 30) => richiestaSchema.parse({ profilo, alimentazione: "mediterranea", budgetSettimanaleEuro: b, minutiPerPasto });

  it("il modulo manda il budget e il tempo per pasto", () => {
    expect(costruisciCorpo({ ...DATI_INIZIALI, budget: "70" }).budgetSettimanaleEuro).toBe(70);
    expect(costruisciCorpo({ ...DATI_INIZIALI, budget: "62,5" }).budgetSettimanaleEuro).toBe(62.5);
    expect(costruisciCorpo({ ...DATI_INIZIALI, budget: "" }).budgetSettimanaleEuro).toBeUndefined();
    expect(costruisciCorpo({ ...DATI_INIZIALI, minuti: "15" }).minutiPerPasto).toBe(15);
    expect(richiestaSchema.safeParse(costruisciCorpo({ ...DATI_INIZIALI, budget: "70" })).success).toBe(true);
  });
  it("il prompt riporta il budget solo se c'è", () => {
    expect(costruisciRichiesta(conBudget(70), obiettivo)).toContain("Budget settimanale: 70 €.");
    expect(costruisciRichiesta(conBudget(undefined), obiettivo)).not.toContain("Budget settimanale");
  });
  it("un piano che costa più del budget è segnalato; uno nei limiti no", () => {
    // 3 pasti x 7 giorni x 4 € = 84 € contro 70 € di budget: oltre il 10% di tolleranza
    const caro = analizzaPiano(settimanaCosto(4), conBudget(70), obiettivo);
    expect(caro.some((a) => a.gravita === "attenzione" && a.testo === "Costo stimato 84 € sopra il budget di 70 €.")).toBe(true);
    expect(analizzaPiano(settimanaCosto(3), conBudget(70), obiettivo).some((a) => a.testo.includes("sopra il budget"))).toBe(false); // 63 €
    expect(analizzaPiano(settimanaCosto(4), conBudget(undefined), obiettivo).some((a) => a.testo.includes("sopra il budget"))).toBe(false);
  });
  it("il budget è settimanale: con meno giorni il tetto scala", () => {
    const r3 = richiestaSchema.parse({ profilo, alimentazione: "mediterranea", giorni: 3, budgetSettimanaleEuro: 70 });
    const tre = { giorni: GIORNI_SETTIMANA.slice(0, 3).map((nome) => ({ nome, pasti: tipi.map((tipo) => ({ ...pasto(920, "x", 40, 100, 40), tipo, costoEuro: 4 })) })) };
    // 3 giorni x 3 pasti x 4 € = 36 € contro 70 x 3/7 = 30 €
    expect(analizzaPiano(tre, r3, obiettivo).some((a) => a.testo === "Costo stimato 36 € sopra il budget di 30 €.")).toBe(true);
  });
  it("il tempo oltre il limite è segnalato come informazione", () => {
    const lento = analizzaPiano(settimanaCosto(1, 45), conBudget(undefined, 30), obiettivo);
    expect(lento.some((a) => a.gravita === "info" && a.testo.includes("45 minuti, oltre i 30"))).toBe(true);
    expect(analizzaPiano(settimanaCosto(1, 30), conBudget(undefined, 30), obiettivo).some((a) => a.testo.includes("oltre i"))).toBe(false);
  });
});
