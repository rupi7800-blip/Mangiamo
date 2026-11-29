import type { Documento } from "./modello";
import { pulisci, testoCella } from "./modello";

/** Testo semplice, leggibile in qualsiasi programma. */
export function comeTesto(doc: Documento): string {
  const righe: string[] = [pulisci(doc.titolo), "=".repeat(Math.min(60, Math.max(8, pulisci(doc.titolo).length)))];
  if (doc.sottotitolo) righe.push(pulisci(doc.sottotitolo));
  for (const s of doc.sezioni) {
    righe.push("", pulisci(s.titolo), "-".repeat(Math.min(60, Math.max(8, pulisci(s.titolo).length))));
    for (const b of s.blocchi) {
      if (b.tipo === "par") righe.push(pulisci(b.testo));
      else if (b.tipo === "elenco") b.voci.forEach((v) => righe.push(`- ${pulisci(v)}`));
      else {
        const celle = [b.intestazioni.map(pulisci), ...b.righe.map((r) => r.map(testoCella))];
        const larg = b.intestazioni.map((_, i) => Math.min(34, Math.max(...celle.map((r) => (r[i] ?? "").replace(/\n/g, " ").length))));
        const riga = (r: string[]) => r.map((c, i) => (c ?? "").replace(/\n/g, " ").padEnd(larg[i])).join(" | ").trimEnd();
        righe.push(riga(celle[0]), larg.map((l) => "-".repeat(l)).join("-+-"));
        celle.slice(1).forEach((r) => righe.push(riga(r)));
      }
    }
  }
  return righe.join("\n") + "\n";
}
