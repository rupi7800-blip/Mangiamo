import { describe, expect, it } from "vitest";
import { ErroreBackup, apriFileBackup, chiaveDaFrase, creaFileBackup, daCancellare, intestazioneBackup, nomeFileBackup, nuovoSale, ultimoBackup, èNomeBackup, type ContenutoBackup } from "./backup";
import { nuovoMembro } from "./famiglia";

const FRASE = "una frase molto lunga e sicura";
const contenuto = (): ContenutoBackup => {
  const io = nuovoMembro("Roberto");
  io.dati.pastiFissi = [{ id: "f1", pasto: { tipo: "merenda", nome: "Yogurt e noci", ingredienti: [{ nome: "yogurt", grammi: 150 }], kcal: 200, proteine: 15, carboidrati: 8, grassi: 10, minuti: 5, costoEuro: 1 } as never, giorni: [0, 2] } as never];
  io.dati.spese = [{ id: "pasta", nome: "pasta", prezzoKg: 1.8 }];
  return { famiglia: { membri: [io, nuovoMembro("Luisa")], attivo: io.id }, modelli: { piano: "claude-sonnet-5-5" }, consumi: { "2026-12": { chiamate: 3 } } };
};

describe("backup", () => {
  it("si ricarica identico con la frase giusta", async () => {
    const c = contenuto(), sale = nuovoSale();
    const testo = await creaFileBackup(c, await chiaveDaFrase(FRASE, sale), sale, new Date("2026-12-06T17:30:00Z"));
    const r = await apriFileBackup(testo, FRASE);
    expect(r.creato).toBe("2026-12-06T17:30:00.000Z");
    expect(r.contenuto.famiglia.membri.map((m) => m.nome)).toEqual(["Roberto", "Luisa"]);
    expect(r.contenuto.famiglia.membri[0].dati.pastiFissi).toHaveLength(1);
    expect(r.contenuto.famiglia.membri[0].dati.spese[0].prezzoKg).toBe(1.8);
    expect(r.contenuto.famiglia.attivo).toBe(c.famiglia.attivo);
    expect(r.contenuto.modelli).toEqual(c.modelli);
    expect(r.contenuto.consumi).toEqual(c.consumi);
  });
  it("il file è cifrato: niente nomi né dati in chiaro, e niente chiave IA", async () => {
    const sale = nuovoSale();
    const testo = await creaFileBackup(contenuto(), await chiaveDaFrase(FRASE, sale), sale);
    expect(testo).not.toContain("Roberto");
    expect(testo).not.toContain("Yogurt");
    expect(testo).not.toContain("sk-ant");
    expect(intestazioneBackup(testo).formato).toBe("mangiamo-backup");
  });
  it("frase sbagliata, file alterato o non valido: errore chiaro", async () => {
    const sale = nuovoSale();
    const testo = await creaFileBackup(contenuto(), await chiaveDaFrase(FRASE, sale), sale);
    await expect(apriFileBackup(testo, "un'altra frase sbagliata")).rejects.toThrow(/Frase sbagliata/);
    const alterato = JSON.parse(testo); alterato.dati = alterato.dati.slice(0, -4) + "AAAA";
    await expect(apriFileBackup(JSON.stringify(alterato), FRASE)).rejects.toBeInstanceOf(ErroreBackup);
    expect(() => intestazioneBackup("non json")).toThrow(ErroreBackup);
    expect(() => intestazioneBackup(JSON.stringify({ formato: "altro" }))).toThrow(/non è un backup/);
    expect(() => intestazioneBackup(JSON.stringify({ ...JSON.parse(testo), versione: 99 }))).toThrow(/più nuova/);
    expect(() => intestazioneBackup(JSON.stringify({ ...JSON.parse(testo), sale: "x" }))).toThrow(/danneggiato/);
  });
  it("un backup senza persone valide non si accetta", async () => {
    const sale = nuovoSale(), c = contenuto(); c.famiglia.membri = [];
    await expect(apriFileBackup(await creaFileBackup(c, await chiaveDaFrase(FRASE, sale), sale), FRASE)).rejects.toThrow(/nessuna persona/);
  });
  it("nomi dei file e copie da tenere", () => {
    expect(nomeFileBackup(new Date(2026, 11, 6, 7, 5))).toBe("mangiamo-backup-2026-12-06-0705.json");
    expect(èNomeBackup("mangiamo-backup-2026-12-06-0705.json")).toBe(true);
    expect(èNomeBackup("altro.json")).toBe(false);
    const nomi = Array.from({ length: 13 }, (_, i) => `mangiamo-backup-2026-12-${String(i + 1).padStart(2, "0")}-1000.json`).concat("foto.png");
    const via = daCancellare(nomi, 10);
    expect(via).toHaveLength(3);
    expect(via).not.toContain("foto.png");
    expect(via).toContain("mangiamo-backup-2026-12-01-1000.json");
    expect(ultimoBackup(nomi)).toBe("mangiamo-backup-2026-12-13-1000.json");
    expect(daCancellare(nomi, 0)).toHaveLength(12); // se ne tiene sempre almeno una
  });
});
