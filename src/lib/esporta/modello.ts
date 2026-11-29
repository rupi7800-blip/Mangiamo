/** Documento neutro: da qui si ricavano testo, Excel, Word e PDF. Nessuna dipendenza dall'app. */
export type Cella = string | number;

export type Blocco =
  | { tipo: "par"; testo: string; grassetto?: boolean }
  | { tipo: "elenco"; voci: string[] }
  | { tipo: "tabella"; intestazioni: string[]; righe: Cella[][]; larghezze?: number[] };

export type Sezione = { titolo: string; blocchi: Blocco[] };

export type Documento = {
  titolo: string;
  sottotitolo?: string;
  /** Pagina in orizzontale (PDF e Word): serve alle tabelle larghe. */
  orizzontale?: boolean;
  sezioni: Sezione[];
};

export const FORMATI = ["pdf", "xlsx", "docx", "txt"] as const;
export type Formato = (typeof FORMATI)[number];

export const MIME: Record<Formato, string> = {
  pdf: "application/pdf",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  txt: "text/plain;charset=utf-8",
};

export const ETICHETTA_FORMATO: Record<Formato, string> = { pdf: "PDF", xlsx: "Excel", docx: "Word", txt: "Testo" };

/** Toglie i caratteri non ammessi in XML (controlli) e normalizza gli a capo. */
export const pulisci = (t: string): string =>
  String(t).replace(/\r\n?/g, "\n").replace(/[^\u0009\u000A -퟿-�\u{10000}-\u{10FFFF}]/gu, "");

export const testoCella = (c: Cella): string => (typeof c === "number" ? String(c).replace(".", ",") : pulisci(c));
