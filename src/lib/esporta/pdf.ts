import type { Documento } from "./modello";
import { pulisci, testoCella } from "./modello";

/** Larghezze dei caratteri di Helvetica (millesimi di corpo) per i codici 32-126. */
const LARG = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278,
  556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015,
  667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611,
  278, 278, 278, 469, 556, 333,
  556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500,
  334, 260, 334, 584];

/** Da carattere a byte della codifica WinAnsi (quella dei font standard del PDF); ? se non esiste. */
const SPECIALI: Record<string, number> = { "€": 0x80, "‚": 0x82, "„": 0x84, "…": 0x85, "‘": 0x91, "’": 0x92, "“": 0x93, "”": 0x94, "•": 0x95, "–": 0x96, "—": 0x97, "™": 0x99 };
function byteWinAnsi(c: string): number {
  const cod = c.codePointAt(0) ?? 63;
  if (cod === 10 || cod === 9) return 32;
  if (cod >= 32 && cod <= 126) return cod;
  if (cod >= 0xa0 && cod <= 0xff) return cod;
  return SPECIALI[c] ?? 63;
}
const esadecimale = (t: string) => [...t].map((c) => byteWinAnsi(c).toString(16).padStart(2, "0")).join("");

function larghezzaCarattere(c: string): number {
  const b = byteWinAnsi(c);
  if (b >= 32 && b <= 126) return LARG[b - 32];
  const base = c.normalize("NFD")[0]; // una "è" misura come una "e"
  const bb = byteWinAnsi(base);
  if (bb >= 32 && bb <= 126) return LARG[bb - 32];
  return b === 0x80 || b === 0xb7 ? (b === 0xb7 ? 278 : 556) : b === 0x95 ? 350 : b === 0x97 ? 1000 : b === 0x96 ? 556 : 556;
}
const larghezza = (t: string, size: number, grassetto: boolean) => ([...t].reduce((a, c) => a + larghezzaCarattere(c), 0) / 1000) * size * (grassetto ? 1.07 : 1);

/** Divide un testo in righe che stanno nella larghezza data; le parole troppo lunghe si spezzano. */
export function spezza(testo: string, max: number, size: number, grassetto = false): string[] {
  const out: string[] = [];
  for (const paragrafo of pulisci(testo).split("\n")) {
    let riga = "";
    for (const parola of paragrafo.split(/\s+/).filter(Boolean)) {
      let p = parola;
      while (larghezza(p, size, grassetto) > max && p.length > 1) { // parola più larga della colonna
        let n = p.length - 1; while (n > 1 && larghezza(p.slice(0, n), size, grassetto) > max) n--;
        if (riga) { out.push(riga); riga = ""; }
        out.push(p.slice(0, n)); p = p.slice(n);
      }
      const prova = riga ? `${riga} ${p}` : p;
      if (larghezza(prova, size, grassetto) <= max) riga = prova; else { if (riga) out.push(riga); riga = p; }
    }
    out.push(riga);
  }
  return out;
}

const num = (n: number) => (Math.round(n * 100) / 100).toString();

export function comePdf(doc: Documento): Uint8Array {
  const orizz = !!doc.orizzontale;
  const W = orizz ? 842 : 595, H = orizz ? 595 : 842, M = 36, PIEDE = 22, util = W - 2 * M;
  const pagine: string[][] = [];
  let ops: string[] = [], y = H - M;
  const testo = (x: number, yb: number, s: string, size: number, grassetto = false, grigio = 0) =>
    ops.push(`${grigio ? `${grigio} g ` : ""}BT /F${grassetto ? 2 : 1} ${size} Tf ${num(x)} ${num(yb)} Td <${esadecimale(s)}> Tj ET${grigio ? " 0 g" : ""}`);
  const nuovaPagina = () => { pagine.push(ops); ops = []; y = H - M; };
  const serve = (h: number) => { if (y - h < M + PIEDE) nuovaPagina(); };

  const riga = (s: string, size: number, grassetto = false, x = M, max = util, extra = 0) => {
    for (const r of spezza(s, max, size, grassetto)) { const lh = size * 1.3; serve(lh); y -= lh; testo(x, y, r, size, grassetto); }
    y -= extra;
  };

  riga(doc.titolo, 20, true, M, util, 4);
  if (doc.sottotitolo) riga(doc.sottotitolo, 10, false, M, util, 6);

  for (const s of doc.sezioni) {
    serve(40); y -= 10;
    riga(s.titolo, 14, true, M, util, 4);
    for (const b of s.blocchi) {
      if (b.tipo === "par") { if (b.grassetto) serve(90); riga(b.testo, b.grassetto ? 11 : 10, !!b.grassetto, M, util, b.grassetto ? 2 : 4); }
      else if (b.tipo === "elenco") b.voci.forEach((v) => { riga(`•  ${v}`, 10, false, M + 8, util - 8, 1); });
      else {
        const pesi = b.larghezze && b.larghezze.length === b.intestazioni.length ? b.larghezze : b.intestazioni.map(() => 1);
        const somma = pesi.reduce((a, c) => a + c, 0) || 1;
        const w = pesi.map((p) => (p / somma) * util), x0 = w.map((_, i) => M + w.slice(0, i).reduce((a, c) => a + c, 0));
        const SZ = 8, LH = SZ * 1.3, PAD = 3;
        const disegna = (celle: string[], intestazione: boolean) => {
          const linee = celle.map((c, i) => spezza(c, w[i] - 2 * PAD, SZ, intestazione));
          const h = Math.max(...linee.map((l) => l.length)) * LH + 2 * PAD;
          if (y - h < M + PIEDE) { nuovaPagina(); if (!intestazione) disegna(b.intestazioni.map(pulisci), true); }
          const top = y;
          if (intestazione) ops.push(`0.89 0.93 0.90 rg ${num(M)} ${num(top - h)} ${num(util)} ${num(h)} re f 0 g`);
          ops.push("0.5 w 0.73 G");
          celle.forEach((_, i) => ops.push(`${num(x0[i])} ${num(top - h)} ${num(w[i])} ${num(h)} re S`));
          ops.push("0 G");
          linee.forEach((ls, i) => ls.forEach((l, k) => testo(x0[i] + PAD, top - PAD - SZ - k * LH + 1.5, l, SZ, intestazione)));
          y -= h;
        };
        disegna(b.intestazioni.map(pulisci), true);
        for (const r of b.righe) disegna(b.intestazioni.map((_, i) => testoCella(r[i] ?? "")), false);
        y -= 8;
      }
    }
  }
  pagine.push(ops);

  // Numero di pagina, ora che si sa quante sono
  pagine.forEach((p, i) => {
    const s = `Pagina ${i + 1} di ${pagine.length}`;
    p.push(`0.45 g BT /F1 8 Tf ${num((W - larghezza(s, 8, false)) / 2)} ${M - 14} Td <${esadecimale(s)}> Tj ET 0 g`);
  });

  const oggetti: string[] = [];
  const nPag = pagine.length;
  oggetti.push("<< /Type /Catalog /Pages 2 0 R >>");
  oggetti.push(`<< /Type /Pages /Kids [${pagine.map((_, i) => `${5 + 2 * i} 0 R`).join(" ")}] /Count ${nPag} >>`);
  oggetti.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  oggetti.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
  pagine.forEach((p, i) => {
    const flusso = p.join("\n");
    oggetti.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${6 + 2 * i} 0 R >>`);
    oggetti.push(`<< /Length ${flusso.length} >>\nstream\n${flusso}\nendstream`);
  });
  const titoloHex = "FEFF" + [...pulisci(doc.titolo)].map((c) => { const u = c.codePointAt(0) as number; return u > 0xffff ? "003F" : u.toString(16).padStart(4, "0"); }).join("");
  oggetti.push(`<< /Title <${titoloHex}> /Producer (Mangiamo) >>`);

  let out = "%PDF-1.4\n";
  const offset: number[] = [];
  oggetti.forEach((o, i) => { offset.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${oggetti.length + 1}\n0000000000 65535 f \n${offset.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  out += `trailer\n<< /Size ${oggetti.length + 1} /Root 1 0 R /Info ${oggetti.length} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  const bytes = new Uint8Array(out.length);
  for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 0xff; // tutto ASCII per costruzione
  return bytes;
}
