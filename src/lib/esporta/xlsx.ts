import type { Blocco, Documento } from "./modello";
import { pulisci } from "./modello";
import { creaZip } from "./zip";

const esc = (t: string) => pulisci(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const colonna = (i: number) => { let s = "", n = i + 1; while (n > 0) { s = String.fromCharCode(65 + ((n - 1) % 26)) + s; n = Math.floor((n - 1) / 26); } return s; };
const enc = (s: string) => new TextEncoder().encode(s);

// Stili: 0 normale, 1 grassetto, 2 titolo, 3 intestazione di tabella, 4 testo a capo
const STILI = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="14"/><name val="Calibri"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE3EEE6"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FFBBBBBB"/></left><right style="thin"><color rgb="FFBBBBBB"/></right><top style="thin"><color rgb="FFBBBBBB"/></top><bottom style="thin"><color rgb="FFBBBBBB"/></bottom><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="5">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

type Riga = { celle: { v: string | number; s: number }[] };

function nomeFoglio(t: string, usati: Set<string>): string {
  let base = pulisci(t).replace(/[\[\]:*?/\\]/g, " ").replace(/\s+/g, " ").trim().slice(0, 31) || "Foglio";
  let n = base, i = 2;
  while (usati.has(n.toLowerCase())) { const suf = ` (${i++})`; n = base.slice(0, 31 - suf.length) + suf; }
  usati.add(n.toLowerCase());
  return n;
}

function righeDi(titolo: string, blocchi: Blocco[]): { righe: Riga[]; larg: number[] } {
  const righe: Riga[] = [{ celle: [{ v: titolo, s: 2 }] }, { celle: [] }];
  const larg: number[] = [];
  const aggiorna = (i: number, v: string | number) => { larg[i] = Math.min(60, Math.max(larg[i] ?? 8, ...String(v).split("\n").map((x) => x.length + 2))); };
  for (const b of blocchi) {
    if (b.tipo === "par") righe.push({ celle: [{ v: b.testo, s: b.grassetto ? 1 : 0 }] });
    else if (b.tipo === "elenco") b.voci.forEach((v) => righe.push({ celle: [{ v: `• ${v}`, s: 0 }] }));
    else {
      righe.push({ celle: b.intestazioni.map((v) => ({ v, s: 3 })) });
      b.intestazioni.forEach((h, i) => aggiorna(i, h));
      for (const r of b.righe) { righe.push({ celle: r.map((v) => ({ v, s: 4 })) }); r.forEach((v, i) => aggiorna(i, v)); }
    }
    righe.push({ celle: [] });
  }
  return { righe, larg };
}

export function comeXlsx(doc: Documento): Uint8Array {
  const usati = new Set<string>();
  const fogli = doc.sezioni.map((s) => ({ nome: nomeFoglio(s.titolo, usati), ...righeDi(s.titolo, s.blocchi) }));
  if (!fogli.length) fogli.push({ nome: "Foglio", ...righeDi(doc.titolo, []) });
  const xmlFoglio = (f: (typeof fogli)[number]) => {
    const cols = f.larg.length ? `<cols>${f.larg.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols>` : "";
    const righe = f.righe.map((r, ri) => `<row r="${ri + 1}">${r.celle.map((c, ci) => {
      const rif = `${colonna(ci)}${ri + 1}`;
      return typeof c.v === "number"
        ? `<c r="${rif}" s="${c.s}"><v>${c.v}</v></c>`
        : `<c r="${rif}" s="${c.s}" t="inlineStr"><is><t xml:space="preserve">${esc(c.v)}</t></is></c>`;
    }).join("")}</row>`).join("");
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>${cols}<sheetData>${righe}</sheetData><pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>`;
  };
  const file = [
    { nome: "[Content_Types].xml", dati: enc(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${fogli.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`) },
    { nome: "_rels/.rels", dati: enc(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`) },
    { nome: "xl/workbook.xml", dati: enc(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${fogli.map((f, i) => `<sheet name="${esc(f.nome)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`) },
    { nome: "xl/_rels/workbook.xml.rels", dati: enc(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${fogli.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${fogli.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`) },
    { nome: "xl/styles.xml", dati: enc(STILI) },
    ...fogli.map((f, i) => ({ nome: `xl/worksheets/sheet${i + 1}.xml`, dati: enc(xmlFoglio(f)) })),
  ];
  return creaZip(file);
}
