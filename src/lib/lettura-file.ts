/**
 * Lettura dei file caricati dall'utente (Excel, Word, testo, PDF, JSON, Markdown, PNG), tutta nel browser.
 * Excel, Word, testo, JSON e Markdown diventano testo; PDF e PNG restano file e li legge l'IA (con la chiave dell'utente).
 */
export const ESTENSIONI = ["xlsx", "docx", "txt", "pdf", "json", "md", "png"] as const;
export type Estensione = (typeof ESTENSIONI)[number];
export const ACCETTA = ESTENSIONI.map((e) => `.${e}`).join(",");
export const NOMI_FORMATI = "Excel (.xlsx), Word (.docx), testo (.txt), PDF, JSON, Markdown (.md), immagine PNG";

export const MAX_BYTES_FILE = 4_000_000;
export const MAX_CARATTERI_FILE = 60_000;
const MAX_VOCI_ZIP = 2_000, MAX_BYTES_ESPANSI = 20_000_000;

export type Contenuto =
  | { nome: string; testo: string; /** Il file era più lungo del limite: l'IA ne legge solo l'inizio. */ troncato?: boolean }
  | { nome: string; mime: "application/pdf" | "image/png"; base64: string };

export class ErroreFile extends Error {}

export const estensioneDi = (nome: string): Estensione | null => {
  const e = nome.toLowerCase().split(".").pop() ?? "";
  return (ESTENSIONI as readonly string[]).includes(e) ? (e as Estensione) : null;
};

const ha = (b: Uint8Array, firma: number[]) => firma.every((x, i) => b[i] === x);

export function base64Di(dati: Uint8Array): string {
  let s = "";
  for (let i = 0; i < dati.length; i += 0x8000) s += String.fromCharCode(...dati.subarray(i, i + 0x8000));
  return btoa(s);
}

const decodificaXml = (t: string) =>
  t.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&amp;/g, "&");

/** Legge le voci di un archivio ZIP (Excel e Word lo sono). Rifiuta archivi sospetti (troppe voci, troppo grandi una volta aperte). */
export async function leggiZip(dati: Uint8Array, vuoleNomi: (nome: string) => boolean): Promise<Map<string, Uint8Array>> {
  const v = new DataView(dati.buffer, dati.byteOffset, dati.byteLength);
  let fine = -1;
  for (let i = dati.length - 22; i >= Math.max(0, dati.length - 65_557); i--) if (v.getUint32(i, true) === 0x06054b50) { fine = i; break; }
  if (fine < 0) throw new ErroreFile("Il file non è un documento valido.");
  const voci = v.getUint16(fine + 10, true);
  let p = v.getUint32(fine + 16, true);
  if (voci > MAX_VOCI_ZIP) throw new ErroreFile("Il file contiene troppe parti.");
  const dec = new TextDecoder(), fuori = new Map<string, Uint8Array>();
  let espanso = 0;
  for (let k = 0; k < voci; k++) {
    if (p + 46 > dati.length || v.getUint32(p, true) !== 0x02014b50) throw new ErroreFile("Il file non è un documento valido.");
    const metodo = v.getUint16(p + 10, true), compresso = v.getUint32(p + 20, true), originale = v.getUint32(p + 24, true);
    const nl = v.getUint16(p + 28, true), el = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true), locale = v.getUint32(p + 42, true);
    const nome = dec.decode(dati.subarray(p + 46, p + 46 + nl));
    p += 46 + nl + el + cl;
    if (!vuoleNomi(nome)) continue;
    espanso += originale;
    if (espanso > MAX_BYTES_ESPANSI) throw new ErroreFile("Il documento è troppo grande.");
    if (locale + 30 > dati.length) throw new ErroreFile("Il file non è un documento valido.");
    const inizio = locale + 30 + v.getUint16(locale + 26, true) + v.getUint16(locale + 28, true);
    const grezzo = dati.subarray(inizio, inizio + compresso);
    if (metodo === 0) fuori.set(nome, grezzo);
    else if (metodo === 8) {
      const flusso = new Blob([grezzo as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
      const buf = new Uint8Array(await new Response(flusso).arrayBuffer());
      if (buf.length > MAX_BYTES_ESPANSI) throw new ErroreFile("Il documento è troppo grande.");
      fuori.set(nome, buf);
    } else throw new ErroreFile("Il documento usa una compressione non supportata.");
  }
  return fuori;
}

const testoDi = (b: Uint8Array | undefined) => (b ? new TextDecoder().decode(b) : "");

/** Testo di un file Word: paragrafi, e le tabelle riga per riga con le celle separate da « | ». */
export async function testoDaDocx(dati: Uint8Array): Promise<string> {
  const z = await leggiZip(dati, (n) => n === "word/document.xml");
  const xml = testoDi(z.get("word/document.xml"));
  if (!xml) throw new ErroreFile("Non trovo il testo nel documento Word.");
  return decodificaXml(xml
    .replace(/<\/w:p>\s*<\/w:tc>/g, "</w:tc>").replace(/<w:tab\/>/g, "\t").replace(/<w:br\/>/g, "\n")
    .replace(/<\/w:tc>/g, " | ").replace(/<\/w:p>/g, "\n").replace(/<\/w:tr>/g, "\n")
    .replace(/<[^>]+>/g, "")).replace(/[ \t]*\|[ \t]*\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

const colonna = (rif: string) => {
  let n = 0;
  for (const c of rif.replace(/[0-9]/g, "")) n = n * 26 + (c.charCodeAt(0) - 64);
  return n - 1;
};

/** Testo di un file Excel: ogni foglio, una riga per riga, le celle separate da tabulazione. */
export async function testoDaXlsx(dati: Uint8Array): Promise<string> {
  const z = await leggiZip(dati, (n) => n === "xl/sharedStrings.xml" || n === "xl/workbook.xml" || /^xl\/worksheets\/sheet\d+\.xml$/.test(n));
  const condivise = [...testoDi(z.get("xl/sharedStrings.xml")).matchAll(/<si>([\s\S]*?)<\/si>/g)]
    .map((m) => decodificaXml([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join("")));
  const nomiFogli = [...testoDi(z.get("xl/workbook.xml")).matchAll(/<sheet [^>]*name="([^"]*)"/g)].map((m) => decodificaXml(m[1]));
  const fogli = [...z.keys()].filter((n) => n.startsWith("xl/worksheets/")).sort((a, b) => Number(a.replace(/\D/g, "")) - Number(b.replace(/\D/g, "")));
  if (!fogli.length) throw new ErroreFile("Non trovo fogli nel file Excel.");
  const parti: string[] = [];
  fogli.forEach((nome, i) => {
    const righe: string[] = [];
    for (const r of testoDi(z.get(nome)).matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
      const celle: string[] = [];
      for (const c of r[1].matchAll(/<c ([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const attr = c[1], corpo = c[2] ?? "";
        const rif = /r="([A-Z]+)\d+"/.exec(attr)?.[1], tipo = /t="([^"]*)"/.exec(attr)?.[1];
        let valore = "";
        if (tipo === "s") valore = condivise[Number(/<v>([\s\S]*?)<\/v>/.exec(corpo)?.[1])] ?? "";
        else if (tipo === "inlineStr") valore = decodificaXml([...corpo.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join(""));
        else valore = decodificaXml(/<v>([\s\S]*?)<\/v>/.exec(corpo)?.[1] ?? "");
        if (rif) celle[colonna(rif)] = valore;
      }
      if (celle.some((x) => x)) righe.push(Array.from(celle, (x) => x ?? "").join("\t"));
    }
    if (righe.length) parti.push(`${nomiFogli[i] ? `Foglio «${nomiFogli[i]}»` : `Foglio ${i + 1}`}\n${righe.join("\n")}`);
  });
  return parti.join("\n\n");
}

/** Legge un file scelto dall'utente. Controlla formato, dimensione e contenuto vero (non solo l'estensione). */
export async function leggiFile(f: { name: string; size: number; arrayBuffer(): Promise<ArrayBuffer> }): Promise<Contenuto> {
  const est = estensioneDi(f.name);
  if (!est) throw new ErroreFile(`Formato non supportato. Puoi caricare: ${NOMI_FORMATI}.`);
  if (f.size > MAX_BYTES_FILE) throw new ErroreFile(`Il file è troppo grande (massimo ${Math.round(MAX_BYTES_FILE / 1_000_000)} MB).`);
  if (f.size === 0) throw new ErroreFile("Il file è vuoto.");
  const dati = new Uint8Array(await f.arrayBuffer());
  const nome = f.name.slice(0, 120);
  if (est === "pdf") {
    if (!ha(dati, [0x25, 0x50, 0x44, 0x46])) throw new ErroreFile("Il file non è un PDF valido.");
    return { nome, mime: "application/pdf", base64: base64Di(dati) };
  }
  if (est === "png") {
    if (!ha(dati, [0x89, 0x50, 0x4e, 0x47])) throw new ErroreFile("Il file non è un'immagine PNG valida.");
    return { nome, mime: "image/png", base64: base64Di(dati) };
  }
  let testo: string;
  if (est === "xlsx" || est === "docx") {
    if (!ha(dati, [0x50, 0x4b])) throw new ErroreFile(est === "xlsx" ? "Il file non è un Excel (.xlsx) valido." : "Il file non è un Word (.docx) valido.");
    testo = est === "xlsx" ? await testoDaXlsx(dati) : await testoDaDocx(dati);
  } else {
    testo = new TextDecoder("utf-8").decode(dati).replace(/^﻿/, "");
    if (est === "json") {
      try { testo = JSON.stringify(JSON.parse(testo), null, 1); } catch { throw new ErroreFile("Il file JSON non è valido."); }
    }
  }
  testo = testo.replace(/\u0000/g, "").trim();
  if (!testo) throw new ErroreFile("Non ho trovato testo nel file.");
  return testo.length > MAX_CARATTERI_FILE ? { nome, testo: testo.slice(0, MAX_CARATTERI_FILE), troncato: true } : { nome, testo };
}
