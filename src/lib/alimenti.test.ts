import { describe, expect, it } from "vitest";
import { aggiungiAlimento, alimentiPerRichiesta, cambiaStagioni, disponibileIn, preparaAlimento, pulisciAlimenti, regolaArchivio, togliAlimento } from "./alimenti";
import { costruisciCorpo, DATI_INIZIALI, leggiFamiglia, nuovoMembro } from "./famiglia";
import { richiestaSchema } from "./schema";
import { costruisciRichiesta } from "./ia";

const A = (nome: string, s: string[] = []) => preparaAlimento(nome, s)!;

describe("archivio alimenti", () => {
  it("prepara, ordina le stagioni e tratta le quattro stagioni come tutto l'anno", () => {
    expect(preparaAlimento("  ", [])).toBeNull();
    expect(A("zucchine", ["estate", "primavera"]).stagioni).toEqual(["primavera", "estate"]);
    expect(A("riso", ["inverno", "estate", "autunno", "primavera"]).stagioni).toEqual([]);
  });

  it("non crea doppioni: lo stesso nome aggiorna le stagioni", () => {
    const l = aggiungiAlimento([A("Zucchine", ["estate"])], A("zucchine", ["primavera"]))!;
    expect(l).toHaveLength(1);
    expect(l[0].stagioni).toEqual(["primavera"]);
  });

  it("si toglie solo su comando, un alimento alla volta", () => {
    const a = A("pere", ["autunno"]), b = A("kiwi", ["inverno"]);
    expect(togliAlimento([a, b], a.id).map((x) => x.nome)).toEqual(["kiwi"]);
    expect(cambiaStagioni([a], a.id, ["inverno"])[0].stagioni).toEqual(["inverno"]);
  });

  it("filtra per stagione solo con la spunta dei prodotti di stagione", () => {
    const l = [A("zucchine", ["estate"]), A("riso"), A("pere", ["autunno"])];
    expect(alimentiPerRichiesta(l, {}).map((x) => x.nome)).toEqual(["zucchine", "riso", "pere"]);
    expect(alimentiPerRichiesta(l, { soloStagione: true, stagione: "estate" }).map((x) => x.nome)).toEqual(["zucchine", "riso"]);
    expect(disponibileIn(l[1], "inverno")).toBe(true);
  });

  it("scarta dati malformati e sopravvive al salvataggio e al ricaricamento", () => {
    expect(pulisciAlimenti([{ id: "1", nome: "a", stagioni: ["estate", "x"] }, { id: "1", nome: "b" }, null, { id: "2", nome: " " }, { id: "3", nome: "A" }])).toEqual([{ id: "1", nome: "a", stagioni: ["estate"] }]);
    const m = nuovoMembro("Roberto"); m.dati.alimenti = [A("ceci")];
    const letta = leggiFamiglia(JSON.stringify({ membri: [m], attivo: m.id }))!;
    expect(letta.membri[0].dati.alimenti.map((x) => x.nome)).toEqual(["ceci"]);
    expect(nuovoMembro("Anna", m.dati).dati.alimenti.map((x) => x.nome)).toEqual(["ceci"]);
  });

  it("arriva alla richiesta e all'IA, con le stagioni", () => {
    expect(costruisciCorpo(DATI_INIZIALI)).not.toHaveProperty("archivioAlimenti");
    const corpo = costruisciCorpo({ ...DATI_INIZIALI, alimenti: [A("zucchine", ["estate"]), A("pere", ["autunno"])], soloStagione: true, stagione: "estate" });
    const r = richiestaSchema.parse(corpo);
    expect(r.archivioAlimenti).toEqual([{ nome: "zucchine", stagioni: ["estate"] }]);
    const t = costruisciRichiesta(r, { kcal: 2000, proteineG: 100, carboidratiG: 250, grassiG: 70 });
    expect(t).toContain("ARCHIVIO ALIMENTI");
    expect(t).toContain("zucchine (estate)");
    expect(regolaArchivio([])).toBe("");
  });
});
