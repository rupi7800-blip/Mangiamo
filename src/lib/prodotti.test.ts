import { cifraJson, nuovaChiaveLocale } from "./cifratura";
import { describe, expect, it } from "vitest";
import { MAX_PRODOTTI, aggiungiProdotto, descriviProdotto, preparaProdotto, pulisciProdotti, testoSpesa, type ProdottoSpesa } from "./prodotti";
import { DATI_INIZIALI, leggiFamiglia, nuovoMembro } from "./famiglia";
import { archivioOnline } from "./archivio";

const prod = (nome: string, q = "", u = "") => preparaProdotto(nome, q, u)!;

describe("prodotti dell'utente nella lista della spesa", () => {
  it("prepara un prodotto con nome, quantità e unità", () => {
    expect(prod("  caffè  ")).toMatchObject({ nome: "caffè" });
    expect(prod("latte", "1,5", "l")).toMatchObject({ nome: "latte", quantita: 1.5, unita: "l" });
    expect(descriviProdotto(prod("latte", "1,5", "l"))).toBe("latte 1,5 l");
    expect(descriviProdotto(prod("caffè"))).toBe("caffè");
    expect(descriviProdotto(prod("uova", "6", "pz"))).toBe("uova 6 pz");
  });
  it("rifiuta nomi vuoti e quantità non valide", () => {
    expect(preparaProdotto("", "", "")).toBeNull();
    expect(preparaProdotto("   ", "2", "kg")).toBeNull();
    for (const q of ["0", "-1", "abc", "1e9", "NaN"]) expect(preparaProdotto("riso", q, "g")).toBeNull();
  });
  it("senza quantità non c'è unità; con unità sconosciuta viene scartata", () => {
    expect(prod("sale", "", "kg").unita).toBeUndefined();
    expect(prod("sale", "2", "tonnellate").unita).toBeUndefined();
  });
  it("il nome è limitato e normalizzato", () => {
    expect(prod("a".repeat(200)).nome).toHaveLength(60);
    expect(prod("pasta    integrale").nome).toBe("pasta integrale");
  });
  it("ogni prodotto ha un identificativo diverso", () => {
    expect(new Set(Array.from({ length: 50 }, () => prod("x").id)).size).toBe(50);
  });
  it("lo stesso prodotto si somma, uno diverso si aggiunge", () => {
    let l: ProdottoSpesa[] = [];
    l = aggiungiProdotto(l, prod("Latte", "1", "l"))!;
    l = aggiungiProdotto(l, prod("latte", "0,5", "l"))!;
    expect(l).toHaveLength(1);
    expect(l[0].quantita).toBe(1.5);
    l = aggiungiProdotto(l, prod("latte", "200", "ml"))!;   // altra unità: voce a parte
    l = aggiungiProdotto(l, prod("caffè"))!;
    expect(l.map(descriviProdotto)).toEqual(["Latte 1,5 l", "latte 200 ml", "caffè"]);
  });
  it("la lista ha un limite", () => {
    let l: ProdottoSpesa[] = [];
    for (let i = 0; i < MAX_PRODOTTI; i++) l = aggiungiProdotto(l, prod("p" + i))!;
    expect(aggiungiProdotto(l, prod("uno in più"))).toBeNull();
    expect(aggiungiProdotto(l, prod("p3"))).not.toBeNull(); // uno già presente si somma
  });
  it("pulisce dati rovinati senza perdere quelli buoni", () => {
    const ok = prod("pane", "2", "pz");
    const sporco = [ok, null, 5, { id: "", nome: "x" }, { id: "a", nome: "  " }, { id: ok.id, nome: "doppione" },
      { id: "b", nome: "olio", quantita: -2, unita: "l", preso: true }, { id: "c", nome: "tè", quantita: 1, unita: "boh" }];
    const l = pulisciProdotti(sporco);
    expect(l.map((p) => p.nome)).toEqual(["pane", "olio", "tè"]);
    expect(l[1]).toEqual({ id: "b", nome: "olio", preso: true });   // quantità non valida: tolta con la sua unità
    expect(l[2].unita).toBeUndefined();
    expect(pulisciProdotti("non una lista")).toEqual([]);
    expect(pulisciProdotti(Array.from({ length: 500 }, (_, i) => ({ id: "i" + i, nome: "x" })))).toHaveLength(MAX_PRODOTTI);
  });
  it("il testo da copiare ha gli ingredienti non in casa e i prodotti non presi", () => {
    const preso = { ...prod("burro"), preso: true };
    const t = testoSpesa(
      [{ nome: "riso", grammi: 300, giaDisponibile: false }, { nome: "olio", grammi: 20, giaDisponibile: true }],
      [prod("caffè"), preso, prod("latte", "1,5", "l")]);
    expect(t).toBe("riso: 300 g\ncaffè\nlatte 1,5 l");
    expect(testoSpesa([{ nome: "riso", grammi: 300, giaDisponibile: false }], [], "68,40 €")).toBe("riso: 300 g\nTotale stimato: 68,40 €");
    expect(testoSpesa([], [], undefined)).toBe("");
  });
});

describe("i prodotti viaggiano con la persona", () => {
  it("le persone nuove partono senza prodotti e non li condividono", () => {
    const a = nuovoMembro("Anna"), b = nuovoMembro("Luca");
    a.dati.prodotti = [prod("caffè")];
    expect(b.dati.prodotti).toEqual([]);
    expect(DATI_INIZIALI.prodotti).toEqual([]);
  });
  it("si ritrovano dal salvataggio locale, anche se i dati vecchi non li avevano", () => {
    const m = nuovoMembro("Anna"); m.dati.prodotti = [prod("caffè")];
    const vecchio = { ...nuovoMembro("Luca") } as { dati: Record<string, unknown> };
    delete vecchio.dati.prodotti;
    const l = leggiFamiglia(JSON.stringify({ membri: [m, vecchio], attivo: m.id }))!;
    expect(l.membri[0].dati.prodotti.map((p) => p.nome)).toEqual(["caffè"]);
    expect(l.membri[1].dati.prodotti).toEqual([]);
  });
  it("online: letti e puliti dall'archivio condiviso", async () => {
    const k = await nuovaChiaveLocale();
    const riga = async (id: string, nome: string, dati: object) => ({ id, nome: "Persona", dati: { cifrato: await cifraJson({ nome, dati }, k, `fam:${id}:dati`) }, esito: null });
    const righe = [await riga("a", "Anna", { prodotti: [{ id: "p1", nome: "caffè" }, { id: "p2" }] }), await riga("b", "Luca", {})];
    const db: any = { from: () => ({ select: () => ({ eq: () => ({ order: async () => ({ data: righe, error: null }) }) }) }) };
    const [a, b] = await archivioOnline(db, "fam", k).carica();
    expect(a.dati.prodotti.map((p) => p.nome)).toEqual(["caffè"]);
    expect(b.dati.prodotti).toEqual([]);
  });
});
