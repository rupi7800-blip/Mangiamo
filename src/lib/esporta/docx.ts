import type { Blocco, Cella, Documento } from "./modello";
import { pulisci, testoCella } from "./modello";
import { creaZip } from "./zip";

const esc = (t: string) => pulisci(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const enc = (s: string) => new TextEncoder().encode(s);
const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';

/** Un paragrafo con un solo tipo di formato; i ritorni a capo diventano interruzioni di riga. */
function paragrafo(testo: string, opz: { stile?: string; grassetto?: boolean; sz?: number; rientro?: number; spazio?: [number, number] } = {}): string {
  const rpr = `${opz.grassetto ? "<w:b/>" : ""}${opz.sz ? `<w:sz w:val="${opz.sz}"/><w:szCs w:val="${opz.sz}"/>` : ""}`;
  const ppr = `${opz.stile ? `<w:pStyle w:val="${opz.stile}"/>` : ""}${opz.spazio ? `<w:spacing w:before="${opz.spazio[0]}" w:after="${opz.spazio[1]}"/>` : ""}${opz.rientro ? `<w:ind w:left="${opz.rientro}"/>` : ""}`;
  const run = pulisci(testo).split("\n").map((r, i) => `${i ? "<w:br/>" : ""}<w:t xml:space="preserve">${esc(r)}</w:t>`).join("");
  return `<w:p>${ppr ? `<w:pPr>${ppr}</w:pPr>` : ""}<w:r>${rpr ? `<w:rPr>${rpr}</w:rPr>` : ""}${run}</w:r></w:p>`;
}

function tabella(b: Extract<Blocco, { tipo: "tabella" }>, larghezzaTotale: number): string {
  const pesi = b.larghezze && b.larghezze.length === b.intestazioni.length ? b.larghezze : b.intestazioni.map(() => 1);
  const somma = pesi.reduce((a, c) => a + c, 0) || 1;
  const w = pesi.map((p) => Math.max(400, Math.floor((p / somma) * larghezzaTotale)));
  const cella = (c: Cella, i: number, intestazione: boolean) =>
    `<w:tc><w:tcPr><w:tcW w:w="${w[i]}" w:type="dxa"/>${intestazione ? '<w:shd w:val="clear" w:color="auto" w:fill="E3EEE6"/>' : ""}</w:tcPr>${paragrafo(typeof c === "number" ? testoCella(c) : c, { grassetto: intestazione, sz: 18, spazio: [20, 20] })}</w:tc>`;
  const riga = (r: Cella[], intestazione: boolean) =>
    `<w:tr>${intestazione ? "<w:trPr><w:cantSplit/><w:tblHeader/></w:trPr>" : "<w:trPr><w:cantSplit/></w:trPr>"}${b.intestazioni.map((_, i) => cella(r[i] ?? "", i, intestazione)).join("")}</w:tr>`;
  const bordo = (n: string) => `<w:${n} w:val="single" w:sz="4" w:space="0" w:color="BBBBBB"/>`;
  return `<w:tbl><w:tblPr><w:tblW w:w="${w.reduce((a, c) => a + c, 0)}" w:type="dxa"/><w:tblBorders>${["top", "left", "bottom", "right", "insideH", "insideV"].map(bordo).join("")}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="70" w:type="dxa"/><w:right w:w="70" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${w.map((x) => `<w:gridCol w:w="${x}"/>`).join("")}</w:tblGrid>${riga(b.intestazioni, true)}${b.righe.map((r) => riga(r, false)).join("")}</w:tbl>${paragrafo("", { spazio: [0, 120] })}`;
}

const STILI = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles ${NS}>
<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri" w:eastAsia="Calibri"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="it-IT"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>
<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:after="60"/></w:pPr><w:rPr><w:b/><w:color w:val="1F5A37"/><w:sz w:val="40"/><w:szCs w:val="40"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="320" w:after="120"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:color w:val="1F5A37"/><w:sz w:val="30"/><w:szCs w:val="30"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="200" w:after="80"/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:sz w:val="24"/><w:szCs w:val="24"/></w:rPr></w:style>
</w:styles>`;

export function comeDocx(doc: Documento): Uint8Array {
  const orizz = !!doc.orizzontale;
  const [pw, ph, margine] = orizz ? [16838, 11906, 720] : [11906, 16838, 1134];
  const util = pw - 2 * margine;
  const corpo: string[] = [paragrafo(doc.titolo, { stile: "Title" })];
  if (doc.sottotitolo) corpo.push(paragrafo(doc.sottotitolo));
  for (const s of doc.sezioni) {
    corpo.push(paragrafo(s.titolo, { stile: "Heading1" }));
    for (const b of s.blocchi) {
      if (b.tipo === "par") corpo.push(paragrafo(b.testo, b.grassetto ? { stile: "Heading2" } : {}));
      else if (b.tipo === "elenco") b.voci.forEach((v) => corpo.push(paragrafo(`•  ${v}`, { rientro: 360, spazio: [0, 40] })));
      else corpo.push(tabella(b, util));
    }
  }
  const sezione = `<w:sectPr><w:pgSz w:w="${pw}" w:h="${ph}"${orizz ? ' w:orient="landscape"' : ""}/><w:pgMar w:top="${margine}" w:right="${margine}" w:bottom="${margine}" w:left="${margine}" w:header="500" w:footer="500" w:gutter="0"/></w:sectPr>`;
  const documento = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:document ${NS}><w:body>${corpo.join("")}${sezione}</w:body></w:document>`;
  return creaZip([
    { nome: "[Content_Types].xml", dati: enc(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`) },
    { nome: "_rels/.rels", dati: enc(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`) },
    { nome: "word/_rels/document.xml.rels", dati: enc(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`) },
    { nome: "word/styles.xml", dati: enc(STILI) },
    { nome: "word/document.xml", dati: enc(documento) },
  ]);
}
