import { deflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { comeDocx } from "./esporta/docx";
import { comeXlsx } from "./esporta/xlsx";
import { crc32 } from "./esporta/zip";
import { ErroreFile, estensioneDi, leggiFile, testoDaDocx, testoDaXlsx } from "./lettura-file";

const file = (nome: string, dati: Uint8Array | string) => {
  const b = typeof dati === "string" ? new TextEncoder().encode(dati) : dati;
  return { name: nome, size: b.length, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer };
};
const doc = { titolo: "Piano", sezioni: [{ titolo: "Lunedì", blocchi: [{ tipo: "par" as const, testo: "Pranzo: riso e lenticchie" }, { tipo: "tabella" as const, intestazioni: ["Pasto", "Piatto"], righe: [["cena", "Merluzzo con patate"], ["colazione", "Yogurt & miele"]] }] }] };

/** Zip con compressione vera (deflate), come lo producono Word ed Excel. */
function zipDeflate(voci: Record<string, string>): Uint8Array {
  const enc = new TextEncoder(), locali: Uint8Array[] = [], centrali: Uint8Array[] = [];
  let off = 0;
  for (const [nome, testo] of Object.entries(voci)) {
    const n = enc.encode(nome), dati = enc.encode(testo), c = new Uint8Array(deflateRawSync(dati)), crc = crc32(dati);
    const l = new DataView(new ArrayBuffer(30)); l.setUint32(0, 0x04034b50, true); l.setUint16(4, 20, true); l.setUint16(8, 8, true); l.setUint32(14, crc, true); l.setUint32(18, c.length, true); l.setUint32(22, dati.length, true); l.setUint16(26, n.length, true);
    const z = new DataView(new ArrayBuffer(46)); z.setUint32(0, 0x02014b50, true); z.setUint16(4, 20, true); z.setUint16(6, 20, true); z.setUint16(10, 8, true); z.setUint32(16, crc, true); z.setUint32(20, c.length, true); z.setUint32(24, dati.length, true); z.setUint16(28, n.length, true); z.setUint32(42, off, true);
    locali.push(new Uint8Array(l.buffer), n, c); centrali.push(new Uint8Array(z.buffer), n); off += 30 + n.length + c.length;
  }
  const dim = centrali.reduce((a, p) => a + p.length, 0), f = new DataView(new ArrayBuffer(22));
  f.setUint32(0, 0x06054b50, true); f.setUint16(8, Object.keys(voci).length, true); f.setUint16(10, Object.keys(voci).length, true); f.setUint32(12, dim, true); f.setUint32(16, off, true);
  const tutto = [...locali, ...centrali, new Uint8Array(f.buffer)], out = new Uint8Array(tutto.reduce((a, p) => a + p.length, 0));
  let o = 0; for (const p of tutto) { out.set(p, o); o += p.length; }
  return out;
}

describe("lettura dei file caricati", () => {
  it("riconosce i formati ammessi e rifiuta gli altri", async () => {
    for (const n of ["a.xlsx", "a.DOCX", "a.txt", "a.pdf", "a.json", "a.md", "a.png"]) expect(estensioneDi(n)).not.toBeNull();
    for (const n of ["a.exe", "a.jpg", "a.html", "senza"]) expect(estensioneDi(n)).toBeNull();
    await expect(leggiFile(file("a.exe", "x"))).rejects.toBeInstanceOf(ErroreFile);
  });

  it("legge testo, markdown e json", async () => {
    expect(await leggiFile(file("a.txt", "﻿riso e ceci"))).toEqual({ nome: "a.txt", testo: "riso e ceci" });
    expect((await leggiFile(file("a.md", "# Piano\n- pesce"))) as { testo: string }).toMatchObject({ testo: "# Piano\n- pesce" });
    expect(((await leggiFile(file("a.json", '{"a":["x","y"]}'))) as { testo: string }).testo).toContain('"x"');
    await expect(leggiFile(file("a.json", "{rotto"))).rejects.toThrow("JSON");
  });

  it("legge i file Word e Excel creati dall'app (senza compressione)", async () => {
    const w = await testoDaDocx(comeDocx(doc));
    expect(w).toContain("Pranzo: riso e lenticchie");
    expect(w).toContain("cena | Merluzzo con patate");
    const x = await testoDaXlsx(comeXlsx(doc));
    expect(x).toContain("Merluzzo con patate");
    expect(x).toContain("Yogurt & miele");
  });

  it("legge i file Word ed Excel compressi, come quelli veri", async () => {
    const docx = zipDeflate({ "word/document.xml": `<w:document><w:body><w:p><w:r><w:t>Colazione: avena &amp; latte</w:t></w:r></w:p><w:tbl><w:tr><w:tc><w:p><w:r><w:t>Cena</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Salmone</w:t></w:r></w:p></w:tc></w:tr></w:tbl></w:body></w:document>` });
    const t = await testoDaDocx(docx);
    expect(t).toContain("Colazione: avena & latte");
    expect(t).toContain("Cena | Salmone");
    const xlsx = zipDeflate({
      "xl/workbook.xml": `<workbook><sheets><sheet name="Spesa" sheetId="1"/></sheets></workbook>`,
      "xl/sharedStrings.xml": `<sst><si><t>latte</t></si><si><t>caffè</t></si></sst>`,
      "xl/worksheets/sheet1.xml": `<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1"><v>2</v></c></row><row r="2"><c r="A2" t="s"><v>1</v></c><c r="C2" t="inlineStr"><is><t>1 kg</t></is></c></row></sheetData></worksheet>`,
    });
    const x = await testoDaXlsx(xlsx);
    expect(x).toContain("Foglio «Spesa»");
    expect(x).toContain("latte\t2");
    expect(x).toContain("caffè\t\t1 kg");
  });

  it("PDF e PNG restano file (li legge l'IA) e si controlla che siano veri", async () => {
    const pdf = await leggiFile(file("p.pdf", "%PDF-1.4 contenuto"));
    expect(pdf).toMatchObject({ mime: "application/pdf" });
    const png = await leggiFile(file("p.png", new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3])));
    expect(png).toMatchObject({ mime: "image/png" });
    await expect(leggiFile(file("falso.pdf", "non sono un pdf"))).rejects.toThrow("PDF");
    await expect(leggiFile(file("falso.png", "non sono un png"))).rejects.toThrow("PNG");
    await expect(leggiFile(file("falso.xlsx", "non sono uno zip"))).rejects.toThrow("Excel");
  });

  it("rifiuta file vuoti, troppo grandi e documenti rovinati", async () => {
    await expect(leggiFile({ name: "a.txt", size: 0, arrayBuffer: async () => new ArrayBuffer(0) })).rejects.toThrow("vuoto");
    await expect(leggiFile({ name: "a.pdf", size: 5_000_000, arrayBuffer: async () => new ArrayBuffer(0) })).rejects.toThrow("grande");
    await expect(leggiFile(file("a.docx", new Uint8Array([0x50, 0x4b, 3, 4, 0, 0, 0, 0])))).rejects.toBeInstanceOf(ErroreFile);
  });
});
