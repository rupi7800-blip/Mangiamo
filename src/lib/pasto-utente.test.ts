import { describe, expect, it } from "vitest";
import { LIMITI, aggiungiPasto, daPasto, kcalDaMacro, pastoVuoto, tipoProposto, togliPastoDelUtente, validaPasto, type CampiPasto, type Pasto } from "./pasto-utente";
import { GIORNI_SETTIMANA, pastoSchema, pianoSchema, richiestaSchema, type Piano } from "./schema";
import { ricalcolaEsito } from "./ricalcolo";
import { analizzaPiano } from "./bilancio";
import { costruisciCorpo, DATI_INIZIALI, type Esito } from "./famiglia";
import { listaSpesa } from "./spesa";

const pasto = (tipo: string, nome = "x", extra: Partial<Pasto> = {}): Pasto => ({
  tipo, nome, ingredienti: [{ nome: "riso", grammi: 80 }], kcal: 700, proteine: 30, carboidrati: 90, grassi: 20, minuti: 20, costoEuro: 3, procedimento: "ok", ...extra,
});
const piano = (giorni = 2): Piano => ({ giorni: GIORNI_SETTIMANA.slice(0, giorni).map((nome) => ({ nome, pasti: [pasto("colazione"), pasto("pranzo"), pasto("cena")] })) });
const valido = (extra: Partial<CampiPasto> = {}): CampiPasto => ({
  tipo: "merenda", nome: "Torta di mele", ingredienti: [{ nome: "mele", grammi: "200" }, { nome: "farina", grammi: "80,5" }],
  proteine: "6", carboidrati: "45,5", grassi: "11", minuti: "40", costoEuro: "2,5", procedimento: "Impasta e inforna.", ...extra,
});

describe("controllo del pasto scritto dall'utente", () => {
  it("accetta un pasto valido e lo segna come dell'utente, con le calorie dai macro", () => {
    const { pasto: p, errori } = validaPasto(valido());
    expect(errori).toEqual({});
    expect(p).toEqual({
      tipo: "merenda", nome: "Torta di mele", ingredienti: [{ nome: "mele", grammi: 200 }, { nome: "farina", grammi: 80.5 }],
      kcal: kcalDaMacro(6, 45.5, 11), proteine: 6, carboidrati: 45.5, grassi: 11, minuti: 40, costoEuro: 2.5, procedimento: "Impasta e inforna.", manuale: true,
    });
    expect(p!.kcal).toBe(Math.round(4 * 6 + 4 * 45.5 + 9 * 11)); // 305
  });
  it("il risultato è sempre accettato dallo schema del piano (lo stesso usato per le risposte dell'IA)", () => {
    expect(pastoSchema.safeParse(validaPasto(valido()).pasto).success).toBe(true);
    const grande = validaPasto(valido({ nome: "n".repeat(LIMITI.nome), procedimento: "p".repeat(LIMITI.procedimento), ingredienti: Array.from({ length: LIMITI.ingredienti }, (_, i) => ({ nome: "i".repeat(LIMITI.ingrediente) + i.toString().slice(0, 0), grammi: String(LIMITI.grammi) })) }));
    expect(grande.errori).toEqual({});
    expect(pastoSchema.safeParse(grande.pasto).success).toBe(true);
    expect(pianoSchema.safeParse(aggiungiPasto(piano(), 0, grande.pasto as Pasto)).success).toBe(true);
  });
  it("il nome è obbligatorio e limitato; gli spazi in eccesso si tolgono", () => {
    expect(validaPasto(valido({ nome: "   " })).errori.nome).toBeTruthy();
    expect(validaPasto(valido({ nome: "a".repeat(LIMITI.nome + 1) })).errori.nome).toBeTruthy();
    expect(validaPasto(valido({ nome: "  Pasta   al   forno " })).pasto?.nome).toBe("Pasta al forno");
  });
  it("gli ingredienti: almeno uno, nome e grammi insieme, quantità valide; le righe vuote si ignorano", () => {
    const e = (ingredienti: CampiPasto["ingredienti"]) => validaPasto(valido({ ingredienti })).errori.ingredienti;
    expect(e([{ nome: "", grammi: "" }])).toMatch(/almeno un ingrediente/);
    expect(e([])).toMatch(/almeno un ingrediente/);
    expect(e([{ nome: "riso", grammi: "" }])).toMatch(/nome e di una quantità/);
    expect(e([{ nome: "", grammi: "50" }])).toMatch(/nome e di una quantità/);
    expect(e([{ nome: "riso", grammi: "abc" }])).toMatch(/nome e di una quantità/);
    expect(e([{ nome: "riso", grammi: "0" }])).toMatch(/da 1 a/);
    expect(e([{ nome: "riso", grammi: "-5" }])).toMatch(/da 1 a/);
    expect(e([{ nome: "riso", grammi: String(LIMITI.grammi + 1) }])).toMatch(/da 1 a/);
    expect(e([{ nome: "x".repeat(LIMITI.ingrediente + 1), grammi: "5" }])).toBeTruthy();
    expect(e(Array.from({ length: LIMITI.ingredienti + 1 }, () => ({ nome: "a", grammi: "1" })))).toMatch(/Al massimo/);
    expect(e([{ nome: "riso", grammi: "80" }, { nome: "", grammi: "" }, { nome: "olio", grammi: "5" }])).toBeUndefined();
    expect(validaPasto(valido({ ingredienti: [{ nome: "riso", grammi: "80" }, { nome: "", grammi: "" }] })).pasto?.ingredienti).toEqual([{ nome: "riso", grammi: 80 }]);
  });
  it("macro, minuti e costo: numeri tra 0 e il massimo, con la virgola", () => {
    for (const k of ["proteine", "carboidrati", "grassi", "minuti", "costoEuro"] as const) {
      expect(validaPasto(valido({ [k]: "" })).errori[k]).toMatch(/Scrivi/);
      expect(validaPasto(valido({ [k]: "abc" })).errori[k]).toMatch(/Scrivi/);
      expect(validaPasto(valido({ [k]: "-1" })).errori[k]).toMatch(/tra 0 e/);
      expect(validaPasto(valido({ [k]: "100000" })).errori[k]).toMatch(/tra 0 e/);
      expect(validaPasto(valido({ [k]: "0" })).errori[k]).toBeUndefined();
    }
    expect(validaPasto(valido({ costoEuro: "1,25" })).pasto?.costoEuro).toBe(1.25);
    expect(validaPasto(valido({ minuti: "12,6" })).pasto?.minuti).toBe(13);
  });
  it("il tipo deve essere uno dei cinque", () => {
    expect(validaPasto(valido({ tipo: "brunch" })).errori.tipo).toBeTruthy();
    for (const t of ["colazione", "spuntino", "pranzo", "merenda", "cena"]) expect(validaPasto(valido({ tipo: t })).errori.tipo).toBeUndefined();
  });
  it("tutti gli errori insieme, senza pasto", () => {
    const r = validaPasto({ tipo: "x", nome: "", ingredienti: [], proteine: "", carboidrati: "", grassi: "", minuti: "", costoEuro: "", procedimento: "p".repeat(LIMITI.procedimento + 1) });
    expect(Object.keys(r.errori).sort()).toEqual(["carboidrati", "costoEuro", "grassi", "ingredienti", "minuti", "nome", "procedimento", "proteine", "tipo"]);
    expect(r.pasto).toBeUndefined();
  });
  it("un pasto del piano diventa il modulo e torna uguale (andata e ritorno)", () => {
    const p = pasto("pranzo", "Riso e ceci", { ingredienti: [{ nome: "riso", grammi: 80.5 }, { nome: "ceci", grammi: 120 }], proteine: 31.5, carboidrati: 90, grassi: 20.5, minuti: 25, costoEuro: 2.65, procedimento: "Cuoci." });
    const campi = daPasto(p);
    expect(campi.proteine).toBe("31,5");
    expect(campi.costoEuro).toBe("2,65");
    const r = validaPasto(campi);
    expect(r.errori).toEqual({});
    expect(r.pasto).toMatchObject({ nome: "Riso e ceci", ingredienti: p.ingredienti, proteine: 31.5, grassi: 20.5, minuti: 25, costoEuro: 2.65, manuale: true });
    expect(daPasto(pasto("cena", "x", { ingredienti: [] })).ingredienti).toEqual([{ nome: "", grammi: "" }]); // sempre almeno una riga da riempire
  });
  it("il modulo vuoto per un pasto nuovo non è valido finché non si compila", () => {
    const v = validaPasto(pastoVuoto("spuntino"));
    expect(v.pasto).toBeUndefined();
    expect(Object.keys(v.errori).sort()).toEqual(["ingredienti", "nome"]);
  });
});

describe("aggiungere e togliere pasti nel piano", () => {
  const nuovo = (tipo: string, nome = "mio") => ({ ...pasto(tipo, nome), manuale: true });
  const tipi = (p: Piano, g = 0) => p.giorni[g].pasti.map((x) => x.tipo);

  it("il pasto va nella posizione giusta della giornata", () => {
    let p = piano();
    p = aggiungiPasto(p, 0, nuovo("merenda"));  expect(tipi(p)).toEqual(["colazione", "pranzo", "merenda", "cena"]);
    p = aggiungiPasto(p, 0, nuovo("spuntino")); expect(tipi(p)).toEqual(["colazione", "spuntino", "pranzo", "merenda", "cena"]);
    p = aggiungiPasto(piano(), 0, nuovo("cena", "dopo")); expect(p.giorni[0].pasti.map((x) => x.nome)).toEqual(["x", "x", "x", "dopo"]); // dopo gli altri della stessa categoria
    p = aggiungiPasto(piano(), 0, nuovo("colazione", "prima")); expect(tipi(p)).toEqual(["colazione", "colazione", "pranzo", "cena"]);
  });
  it("non modifica l'originale e tocca solo il giorno scelto", () => {
    const originale = piano();
    const copia = JSON.stringify(originale);
    const p = aggiungiPasto(originale, 1, nuovo("merenda"));
    expect(JSON.stringify(originale)).toBe(copia);
    expect(p.giorni[0]).toBe(originale.giorni[0]);
    expect(p.giorni[1].pasti).toHaveLength(4);
  });
  it("giorno inesistente: errore", () => {
    expect(() => aggiungiPasto(piano(), 5, nuovo("cena"))).toThrow(RangeError);
    expect(() => aggiungiPasto(piano(), -1, nuovo("cena"))).toThrow(RangeError);
  });
  it("si tolgono solo i pasti dell'utente", () => {
    const p = aggiungiPasto(piano(), 0, nuovo("merenda"));
    const senza = togliPastoDelUtente(p, 0, 2);
    expect(tipi(senza)).toEqual(["colazione", "pranzo", "cena"]);
    expect(tipi(p)).toHaveLength(4); // originale intatto
    expect(() => togliPastoDelUtente(p, 0, 0)).toThrow(/solo i pasti scritti o modificati da te/);
    expect(() => togliPastoDelUtente(p, 0, 9)).toThrow(RangeError);
    expect(() => togliPastoDelUtente(p, 9, 0)).toThrow(RangeError);
  });
  it("il tipo proposto è il primo che manca quel giorno", () => {
    expect(tipoProposto(piano(), 0)).toBe("spuntino");
    expect(tipoProposto(aggiungiPasto(piano(), 0, nuovo("spuntino")), 0)).toBe("merenda");
    const tutti = { giorni: [{ nome: "Lunedì", pasti: ["colazione", "spuntino", "pranzo", "merenda", "cena"].map((t) => pasto(t)) }] };
    expect(tipoProposto(tutti, 0)).toBe("spuntino");
  });
});

describe("controlli dopo una modifica dell'utente", () => {
  const richiesta = costruisciCorpo({ ...DATI_INIZIALI, giorni: "2", ingredienti: "riso", kcal: "2100" });
  const r = richiestaSchema.parse(richiesta);
  const esito = (p: Piano): Esito => ({
    obiettivo: { kcal: 2100, proteineG: 100, carboidratiG: 260, grassiG: 70 }, calorieAutomatiche: false, piano: p,
    avvisi: [{ gravita: "attenzione", testo: "Revisione: poco sale" }, { gravita: "info", testo: "vecchio avviso" }], spesa: [], nota: "", richiesta,
  });

  it("i pasti dell'utente non sono segnalati come «non richiesti»", () => {
    const p = aggiungiPasto(piano(), 0, { ...pasto("merenda", "mia"), manuale: true });
    const a = analizzaPiano(p, r, { kcal: 2100, proteineG: 100, carboidratiG: 260, grassiG: 70 });
    expect(a.some((x) => x.testo.includes("non richiesti"))).toBe(false);
    // lo stesso pasto non segnato come dell'utente invece sì (l'IA non deve aggiungerne)
    const b = analizzaPiano(aggiungiPasto(piano(), 0, pasto("merenda", "ia")), r, { kcal: 2100, proteineG: 100, carboidratiG: 260, grassiG: 70 });
    expect(b.some((x) => x.testo === "Lunedì: pasti non richiesti (merenda).")).toBe(true);
  });
  it("un pasto dell'utente al posto di uno mancante lo fa risultare presente", () => {
    const senzaCena: Piano = { giorni: piano().giorni.map((g) => ({ ...g, pasti: g.pasti.filter((x) => x.tipo !== "cena") })) };
    const r2 = richiestaSchema.parse(richiesta);
    expect(analizzaPiano(senzaCena, r2, { kcal: 2100, proteineG: 100, carboidratiG: 260, grassiG: 70 }).filter((x) => x.testo.includes("mancano cena"))).toHaveLength(2);
    const con = aggiungiPasto(aggiungiPasto(senzaCena, 0, { ...pasto("cena", "mia"), manuale: true }), 1, { ...pasto("cena", "mia"), manuale: true });
    expect(analizzaPiano(con, r2, { kcal: 2100, proteineG: 100, carboidratiG: 260, grassiG: 70 }).some((x) => x.testo.includes("mancano"))).toBe(false);
  });
  it("ricalcola avvisi e spesa; conserva le note della revisione", () => {
    const base = esito(piano());
    const p = aggiungiPasto(piano(), 0, { ...pasto("merenda", "mia", { ingredienti: [{ nome: "mele", grammi: 200 }], kcal: 3000, proteine: 10, carboidrati: 500, grassi: 100 }), manuale: true });
    const nuovo = ricalcolaEsito(base, p);
    expect(nuovo.piano).toBe(p);
    expect(nuovo.spesa.find((v) => v.nome === "mele")).toEqual({ nome: "mele", grammi: 200, giaDisponibile: false });
    expect(nuovo.spesa.find((v) => v.nome === "riso")?.giaDisponibile).toBe(true); // ingredienti scritti nel modulo
    expect(nuovo.avvisi.some((a) => a.testo === "vecchio avviso")).toBe(false);
    expect(nuovo.avvisi.some((a) => a.testo === "Revisione: poco sale")).toBe(true);
    expect(nuovo.avvisi.some((a) => a.testo.startsWith("Calorie medie"))).toBe(true); // ora le calorie sono fuori obiettivo
    expect(nuovo.obiettivo).toEqual(base.obiettivo);
    expect(nuovo.richiesta).toBe(base.richiesta);
  });
  it("con una richiesta non leggibile aggiorna solo piano e spesa, senza errori", () => {
    const rotto = { ...esito(piano()), richiesta: { qualcosa: 1 } };
    const nuovo = ricalcolaEsito(rotto, aggiungiPasto(piano(), 0, { ...pasto("merenda", "m", { ingredienti: [{ nome: "mele", grammi: 5 }] }), manuale: true }));
    expect(nuovo.avvisi).toEqual(rotto.avvisi);
    expect(nuovo.spesa.map((v) => v.nome)).toContain("mele");
  });
  it("la lista della spesa somma i grammi del pasto dell'utente a quelli già presenti", () => {
    const p = aggiungiPasto(piano(1), 0, { ...pasto("merenda", "m", { ingredienti: [{ nome: "Riso", grammi: 50 }] }), manuale: true });
    expect(listaSpesa(p, []).find((v) => v.nome === "riso")?.grammi).toBe(80 * 3 + 50);
  });
});
