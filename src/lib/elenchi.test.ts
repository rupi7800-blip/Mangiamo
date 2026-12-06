import { describe, expect, it } from "vitest";
import { cercaIn, contatore, pagina, perNome, senzaAccenti } from "./elenchi";
import { ID_PIANO_MIO, aggiungiPiattoMio, modificaPiatto, togliPiatto, tuttiIPiatti, aggiungiPianoEsempio, MAX_PIANI_ESEMPIO } from "./piani-esempio";

describe("liste: ricerca e pagine", () => {
  const cibi = ["Zucchine trifolate", "Fagioli cannellini", "Caffè", "Pasta e fagioli", "Mela"];
  it("cerca senza maiuscole né accenti, con tutte le parole in qualunque ordine", () => {
    expect(senzaAccenti("  CAFFÈ  amaro ")).toBe("caffe amaro");
    expect(cercaIn(cibi, "caffe", (x) => x)).toEqual(["Caffè"]);
    expect(cercaIn(cibi, "fagioli pasta", (x) => x)).toEqual(["Pasta e fagioli"]);
    expect(cercaIn(cibi, "zucch", (x) => x)).toHaveLength(1);
    expect(cercaIn(cibi, "", (x) => x)).toHaveLength(5);
    expect(cercaIn(cibi, "xyz", (x) => x)).toEqual([]);
  });
  it("ordina in italiano e divide in pagine", () => {
    expect([...cibi].sort(perNome((x) => x))[0]).toBe("Caffè");
    expect(pagina([1, 2, 3, 4, 5], 2)).toEqual({ voci: [1, 2], altre: 3 });
    expect(pagina([1], 40)).toEqual({ voci: [1], altre: 0 });
    expect(contatore(3, 120)).toBe("3 di 120");
    expect(contatore(5, 5)).toBe("5");
  });
});

describe("i miei piatti", () => {
  const base = aggiungiPianoEsempio([], "dieta.docx", "riassunto", [
    { pasto: "colazione", nome: "Yogurt e noci", ingredienti: ["yogurt", "noci"] },
    { pasto: "pranzo", nome: "Pasta e ceci", ingredienti: ["pasta", "ceci"] },
  ])!;
  it("li elenca con il file di provenienza", () => {
    const l = tuttiIPiatti(base);
    expect(l).toHaveLength(2);
    expect(l[1]).toMatchObject({ nome: "Pasta e ceci", fonte: "dieta.docx", indice: 1, pianoId: base[0].id });
  });
  it("toglie e corregge un piatto alla volta, senza toccare gli altri", () => {
    const senza = togliPiatto(base, base[0].id, 0);
    expect(senza[0].piatti).toHaveLength(1);
    expect(base[0].piatti).toHaveLength(2); // l'originale non cambia
    const corretto = modificaPiatto(base, base[0].id, 1, { pasto: "cena", nome: "Pasta e ceci", ingredienti: ["pasta", "ceci", "rosmarino"] })!;
    expect(corretto[0].piatti![1]).toEqual({ pasto: "cena", nome: "Pasta e ceci", ingredienti: ["pasta", "ceci", "rosmarino"] });
    expect(modificaPiatto(base, base[0].id, 1, { pasto: "pranzo", nome: "", ingredienti: [] })).toBeNull();
    expect(modificaPiatto(base, base[0].id, 1, { pasto: "colazione", nome: "Yogurt e noci", ingredienti: [] })).toBeNull(); // doppione
    expect(modificaPiatto(base, "x", 0, { pasto: "pranzo", nome: "a", ingredienti: [] })).toBeNull();
  });
  it("aggiunge piatti scritti a mano in un solo gruppo, senza doppioni", () => {
    const a = aggiungiPiattoMio(base, { pasto: "cena", nome: "Frittata di zucchine", ingredienti: ["uova", "zucchine"] })!;
    expect(a.find((x) => x.id === ID_PIANO_MIO)?.piatti).toHaveLength(1);
    const b = aggiungiPiattoMio(a, { pasto: "cena", nome: "Minestrone", ingredienti: [] })!;
    expect(b.filter((x) => x.id === ID_PIANO_MIO)).toHaveLength(1);
    expect(tuttiIPiatti(b).filter((x) => x.fonte === "scritto da me")).toHaveLength(2);
    expect(aggiungiPiattoMio(b, { pasto: "cena", nome: "minestrone", ingredienti: [] })).toBeNull();
    expect(aggiungiPiattoMio(base, { pasto: "cena", nome: "  ", ingredienti: [] })).toBeNull();
    let pieno = base; for (let i = 0; i < MAX_PIANI_ESEMPIO - 1; i++) pieno = aggiungiPianoEsempio(pieno, `f${i}`, "t")!;
    expect(aggiungiPiattoMio(pieno, { pasto: "cena", nome: "Nuovo", ingredienti: [] })).toBeNull(); // niente posto per il gruppo
  });
});
