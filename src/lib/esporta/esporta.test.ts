import { describe, expect, it } from "vitest";
import { FORMATI, MIME, comeDocx, comePdf, comeTesto, comeXlsx, costruisciDocumento, genera, nomeFile, slug, type Documento } from "./index";
import { crc32, creaZip } from "./zip";
import { spezza } from "./pdf";

const dec = (b: Uint8Array) => new TextDecoder().decode(b);
const piano = (giorni = 2) => ({
  giorni: ["Lunedì", "Martedì", "Mercoledì", "Giovedì", "Venerdì", "Sabato", "Domenica"].slice(0, giorni).map((nome) => ({
    nome, pasti: [
      { tipo: "colazione", nome: "Yogurt & avena <buono>", ingredienti: [{ nome: "yogurt", grammi: 200 }, { nome: "avena", grammi: 60.5 }], kcal: 554, proteine: 28, carboidrati: 70, grassi: 18, minuti: 5, costoEuro: 1.8, procedimento: "Mescola.\nServi." },
      { tipo: "pranzo", nome: "Pasta «integrale» — 90 € no", ingredienti: [{ nome: "pasta", grammi: 90 }], kcal: 852, proteine: 40, carboidrati: 110, grassi: 28, minuti: 25, costoEuro: 2.6, procedimento: "Cuoci. ".repeat(40), manuale: true },
    ],
  })),
});
const lista = { titoloVoci: "Dal piano di Roberto", voci: [{ nome: "riso", grammi: 300, giaDisponibile: true }, { nome: "pesce", grammi: 450, giaDisponibile: false }], prodotti: [{ testo: "latte 1,5 l", preso: false }], costo: "Costo stimato della spesa: 63,00 € a settimana" };
const documento = (ambito: "piano" | "spesa" | "tutto" = "tutto", giorni = 2) => costruisciDocumento({
  nomeApp: "Mangiamo", data: new Date(2026, 10, 29), ambito, lista,
  persone: [{ nome: "Roberto", piano: piano(giorni), obiettivo: { kcal: 2500, proteineG: 100, carboidratiG: 300, grassiG: 80 }, costo: { totale: 63, giorni, settimanale: 63 } }],
});

// ---- piccoli strumenti per leggere ciò che abbiamo scritto, senza librerie
function leggiZip(z: Uint8Array): Record<string, Uint8Array> {
  const v = new DataView(z.buffer, z.byteOffset, z.byteLength);
  const out: Record<string, Uint8Array> = {};
  const fine = z.length - 22;
  expect(v.getUint32(fine, true)).toBe(0x06054b50);
  const n = v.getUint16(fine + 10, true);
  let p = v.getUint32(fine + 16, true);
  for (let i = 0; i < n; i++) {
    expect(v.getUint32(p, true)).toBe(0x02014b50);
    const crc = v.getUint32(p + 16, true), dim = v.getUint32(p + 24, true), ln = v.getUint16(p + 28, true), off = v.getUint32(p + 42, true);
    const nome = dec(z.subarray(p + 46, p + 46 + ln));
    expect(v.getUint32(off, true)).toBe(0x04034b50);
    const dati = z.subarray(off + 30 + v.getUint16(off + 26, true), off + 30 + v.getUint16(off + 26, true) + dim);
    expect(crc32(dati)).toBe(crc);
    out[nome] = dati; p += 46 + ln;
  }
  return out;
}
/** Controllo di buona formazione XML: tag chiusi nell'ordine giusto, attributi tra virgolette, niente "&" isolati. */
function xmlBuono(xml: string) {
  const pila: string[] = [];
  expect(xml.replace(/&(amp|lt|gt|quot|apos|#\d+);/g, "")).not.toContain("&");
  for (const m of xml.matchAll(/<(\/?)([A-Za-z_][\w:.-]*)((?:\s+[\w:.-]+="[^"<]*")*)\s*(\/?)>/g)) {
    if (m[1]) expect(pila.pop()).toBe(m[2]); else if (!m[4]) pila.push(m[2]);
  }
  expect(pila).toEqual([]);
  expect(xml.replace(/<\?xml[^>]*\?>/, "").replace(/<(\/?)([A-Za-z_][\w:.-]*)((?:\s+[\w:.-]+="[^"<]*")*)\s*(\/?)>/g, "").replace(/[^<>]/g, "")).toBe("");
}

describe("zip", () => {
  it("crc32 corretto sui valori noti", () => {
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
    expect(crc32(new Uint8Array())).toBe(0);
  });
  it("archivio leggibile, con nomi e contenuti uguali", () => {
    const z = creaZip([{ nome: "a/è.txt", dati: new TextEncoder().encode("ciao") }, { nome: "b.bin", dati: new Uint8Array([0, 1, 2, 255]) }]);
    const f = leggiZip(z);
    expect(Object.keys(f)).toEqual(["a/è.txt", "b.bin"]);
    expect(dec(f["a/è.txt"])).toBe("ciao");
    expect([...f["b.bin"]]).toEqual([0, 1, 2, 255]);
  });
  it("è identico a ogni esportazione (data fissa)", () => {
    const a = comeXlsx(documento()), b = comeXlsx(documento());
    expect(Buffer.from(a).equals(Buffer.from(b))).toBe(true);
  });
});

describe("testo", () => {
  it("contiene titolo, giorni, pasti, ingredienti e la lista", () => {
    const t = comeTesto(documento());
    for (const x of ["Mangiamo: Piano alimentare e lista della spesa", "Lunedì", "Martedì", "Yogurt & avena <buono>", "yogurt 200 g, avena 60.5 g", "Costo stimato della spesa: 63,00 € a settimana", "riso", "già in casa", "latte 1,5 l", "Indicazioni generali"]) expect(t).toContain(x);
    expect(t).toContain("colazione");
    expect(t).toContain("pranzo (tuo)");
  });
  it("una colonna per cella e nessun a capo dentro la tabella", () => {
    const righe = comeTesto(documento("spesa")).split("\n");
    const i = righe.findIndex((r) => r.startsWith("Ingrediente"));
    expect(righe[i]).toMatch(/Ingrediente\s+\|\s+Quantità \(g\)\s+\|\s+Note/);
    expect(righe[i + 2]).toMatch(/^riso\s+\|\s+300\s+\|\s+già in casa$/);
  });
});

describe("Excel", () => {
  const z = leggiZip(comeXlsx(documento()));
  it("contiene le parti obbligatorie e un foglio per sezione", () => {
    for (const n of ["[Content_Types].xml", "_rels/.rels", "xl/workbook.xml", "xl/_rels/workbook.xml.rels", "xl/styles.xml", "xl/worksheets/sheet1.xml", "xl/worksheets/sheet2.xml", "xl/worksheets/sheet3.xml"]) expect(z).toHaveProperty([n]);
    const w = dec(z["xl/workbook.xml"]);
    expect(w).toContain('name="Piano alimentare"'); expect(w).toContain('name="Lista della spesa"'); expect(w).toContain('name="Note"');
  });
  it("XML ben formato in ogni parte", () => { for (const [n, d] of Object.entries(z)) { void n; xmlBuono(dec(d)); } });
  it("numeri come numeri, testo con a capo e simboli protetti", () => {
    const s = dec(z["xl/worksheets/sheet1.xml"]);
    expect(s).toContain("<v>554</v>"); expect(s).toContain("<v>60.5</v>".replace("60.5", "1.8"));
    expect(s).toContain("Yogurt &amp; avena &lt;buono&gt;");
    expect(s).toContain("Mescola.\nServi.");
    expect(s).toContain('<pageSetup paperSize="9" orientation="landscape"');
  });
  it("nomi dei fogli validi e unici anche con titoli difficili", () => {
    const d: Documento = { titolo: "x", sezioni: ["Lista: spesa/prodotti?", "Lista: spesa/prodotti?", "A".repeat(50), "[x]"].map((titolo) => ({ titolo, blocchi: [] })) };
    const w = dec(leggiZip(comeXlsx(d))["xl/workbook.xml"]);
    const nomi = [...w.matchAll(/<sheet name="([^"]*)"/g)].map((m) => m[1]);
    expect(nomi).toHaveLength(4);
    expect(new Set(nomi.map((n) => n.toLowerCase())).size).toBe(4);
    for (const n of nomi) { expect(n.length).toBeLessThanOrEqual(31); expect(n).not.toMatch(/[\[\]:*?/\\]/); }
  });
  it("un documento senza sezioni resta un file valido", () => {
    expect(() => leggiZip(comeXlsx({ titolo: "vuoto", sezioni: [] }))).not.toThrow();
  });
});

describe("Word", () => {
  const z = leggiZip(comeDocx(documento()));
  it("parti obbligatorie e XML ben formato", () => {
    for (const n of ["[Content_Types].xml", "_rels/.rels", "word/document.xml", "word/styles.xml", "word/_rels/document.xml.rels"]) expect(z).toHaveProperty([n]);
    for (const d of Object.values(z)) xmlBuono(dec(d));
  });
  it("titoli, tabelle e pagina orizzontale", () => {
    const d = dec(z["word/document.xml"]);
    expect(d).toContain('w:pStyle w:val="Title"'); expect(d).toContain('w:pStyle w:val="Heading1"');
    expect((d.match(/<w:tbl>/g) ?? []).length).toBeGreaterThanOrEqual(4); // 2 giorni + ingredienti + prodotti
    expect(d).toContain('w:orient="landscape"');
    expect(d).toContain("Yogurt &amp; avena &lt;buono&gt;");
    expect(d).toContain("<w:br/>"); // a capo del procedimento
  });
  it("la lista da sola è in verticale", () => {
    expect(dec(leggiZip(comeDocx(documento("spesa")))["word/document.xml"])).not.toContain("landscape");
  });
  it("ogni tabella è seguita da un paragrafo (richiesto da Word) e ha la griglia delle colonne", () => {
    const d = dec(z["word/document.xml"]);
    expect(d).not.toMatch(/<\/w:tbl><w:sectPr/);
    expect((d.match(/<w:gridCol /g) ?? []).length).toBeGreaterThan(10);
  });
});

describe("PDF", () => {
  const pdf = (d: Documento) => dec(comePdf(d));
  it("struttura valida: intestazione, tabella dei riferimenti precisa, fine file", () => {
    const s = pdf(documento());
    expect(s.startsWith("%PDF-1.4\n")).toBe(true);
    expect(s.trimEnd().endsWith("%%EOF")).toBe(true);
    const xref = Number(s.match(/startxref\n(\d+)\n%%EOF/)![1]);
    expect(s.slice(xref, xref + 4)).toBe("xref");
    const voci = [...s.slice(xref).matchAll(/(\d{10}) 00000 n /g)].map((m) => Number(m[1]));
    voci.forEach((off, i) => expect(s.slice(off, off + `${i + 1} 0 obj`.length)).toBe(`${i + 1} 0 obj`));
    expect(s).toMatch(/\/Size (\d+)/); expect(Number(s.match(/\/Size (\d+)/)![1])).toBe(voci.length + 1);
  });
  it("la lunghezza dichiarata di ogni flusso è esatta", () => {
    const s = pdf(documento());
    const flussi = [...s.matchAll(/<< \/Length (\d+) >>\nstream\n([\s\S]*?)\nendstream/g)];
    expect(flussi.length).toBeGreaterThan(0);
    for (const f of flussi) expect(f[2].length).toBe(Number(f[1]));
  });
  it("numero di pagine coerente e piè di pagina", () => {
    const s = pdf(documento("tutto", 7));
    const n = Number(s.match(/\/Count (\d+)/)![1]);
    expect(n).toBeGreaterThan(1);
    expect((s.match(/\/Type \/Page /g) ?? []).length).toBe(n);
    const hex = (t: string) => [...t].map((c) => c.charCodeAt(0).toString(16).padStart(2, "0")).join("");
    expect(s).toContain(hex(`Pagina ${n} di ${n}`));
  });
  it("orientamento: orizzontale con il piano, verticale con la sola lista", () => {
    expect(pdf(documento("piano"))).toContain("/MediaBox [0 0 842 595]");
    expect(pdf(documento("spesa"))).toContain("/MediaBox [0 0 595 842]");
  });
  it("accenti e simboli sono codificati WinAnsi (è = e8, € = 80)", () => {
    const hex = [...pdf({ titolo: "è €", sezioni: [] }).matchAll(/<([0-9a-f]+)> Tj/g)].map((m) => m[1]);
    expect(hex[0]).toBe("e82080");
  });
  it("il testo non esce dalla colonna e le parole lunghe si spezzano", () => {
    const righe = spezza("Supercalifragilistichespiralidoso ".repeat(3) + "e frase normale con parole brevi", 60, 8);
    expect(righe.length).toBeGreaterThan(2);
    for (const r of righe) expect(r.length).toBeGreaterThan(0);
    expect(righe.join("").replace(/\s/g, "")).toBe(("Supercalifragilistichespiralidoso".repeat(3) + "efrasenormaleconparolebrevi"));
    expect(spezza("uno\ndue", 500, 10)).toEqual(["uno", "due"]);
  });
  it("un titolo di giorno non resta solo in fondo alla pagina", () => {
    const s = pdf(documento("piano", 7));
    const flussi = [...s.matchAll(/<< \/Length \d+ >>\nstream\n([\s\S]*?)\nendstream/g)].map((m) => m[1]);
    expect(flussi.length).toBeGreaterThan(2);
    let titoli = 0;
    for (const f of flussi) {
      const i = f.lastIndexOf("/F2 11 Tf"); // titolo del giorno (grassetto, corpo 11)
      if (i < 0) continue;
      titoli++;
      expect(f.slice(i)).toContain(" re f"); // dopo di lui c'è almeno l'intestazione colorata della tabella
    }
    expect(titoli).toBeGreaterThan(1);
  });
  it("niente errori con un documento vuoto o molto lungo", () => {
    expect(() => comePdf({ titolo: "vuoto", sezioni: [] })).not.toThrow();
    const lungo: Documento = { titolo: "lungo", sezioni: [{ titolo: "t", blocchi: [{ tipo: "tabella", intestazioni: ["a", "b"], righe: Array.from({ length: 400 }, (_, i) => [`riga ${i}`, "x".repeat(300)]) }] }] };
    const s = pdf(lungo); expect(Number(s.match(/\/Count (\d+)/)![1])).toBeGreaterThan(5);
  });
});

describe("documenti e nomi dei file", () => {
  it("il piano riporta obiettivo, costo, totali del giorno e i pasti dell'utente", () => {
    const t = comeTesto(documento("piano"));
    expect(t).toContain("Obiettivo giornaliero: 2500 kcal");
    expect(t).toContain("Totale del giorno");
    expect(t).toMatch(/Totale del giorno\s+\|\s+\|\s+1406/); // 554 + 852
    expect(t).not.toContain("Lista della spesa");
  });
  it("l'ambito sceglie le sezioni", () => {
    expect(documento("spesa").sezioni.map((s) => s.titolo)).toEqual(["Lista della spesa", "Note"]);
    expect(documento("piano").sezioni.map((s) => s.titolo)).toEqual(["Piano alimentare", "Note"]);
    expect(documento("tutto").sezioni.map((s) => s.titolo)).toEqual(["Piano alimentare", "Lista della spesa", "Note"]);
  });
  it("più persone: una sezione ciascuna", () => {
    const d = costruisciDocumento({ nomeApp: "Mangiamo", data: new Date(2026, 0, 5), ambito: "piano", famiglia: true,
      persone: [{ nome: "Anna", piano: piano(1) }, { nome: "Luca", piano: piano(1) }] });
    expect(d.sezioni.map((s) => s.titolo)).toEqual(["Piano di Anna", "Piano di Luca", "Note"]);
    expect(d.sottotitolo).toBe("Anna, Luca · creato il 05/01/2026");
  });
  it("nomi dei file sicuri", () => {
    const base = { nomeApp: "Mangiamo", data: new Date(2026, 10, 29) };
    expect(nomeFile({ ...base, ambito: "tutto", persone: ["Roberto"], formato: "pdf" })).toBe("mangiamo-piano-e-spesa-roberto-2026-11-29.pdf");
    expect(nomeFile({ ...base, ambito: "spesa", persone: ["Anna", "Luca"], formato: "xlsx" })).toBe("mangiamo-spesa-famiglia-2026-11-29.xlsx");
    expect(nomeFile({ nomeApp: "Cucina di Casa!", data: new Date(2026, 0, 5), ambito: "piano", persone: ["Zoë / ../x"], formato: "docx" })).toBe("cucina-di-casa-piano-zoe-x-2026-01-05.docx");
    expect(nomeFile({ ...base, ambito: "piano", persone: [], formato: "txt" })).toBe("mangiamo-piano-2026-11-29.txt");
    expect(slug("###")).toBe("file");
  });
  it("ogni formato ha il suo tipo di file e produce dati", () => {
    for (const f of FORMATI) { expect(MIME[f]).toBeTruthy(); expect(genera(documento(), f).length).toBeGreaterThan(100); }
    expect(MIME.pdf).toBe("application/pdf");
  });
});
