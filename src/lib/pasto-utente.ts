import type { Piano } from "./schema";
import { TIPI_PASTO } from "./tipi";

export type Pasto = Piano["giorni"][0]["pasti"][0];

/** Valori del modulo di un pasto: tutto testo finché non si controlla. */
export type CampiPasto = {
  tipo: string; nome: string;
  ingredienti: { nome: string; grammi: string }[];
  proteine: string; carboidrati: string; grassi: string;
  minuti: string; costoEuro: string; procedimento: string;
};
export type Errori = Partial<Record<"tipo" | "nome" | "ingredienti" | "proteine" | "carboidrati" | "grassi" | "minuti" | "costoEuro" | "procedimento", string>>;

export const LIMITI = { nome: 200, ingrediente: 80, ingredienti: 40, grammi: 10000, macro: 500, minuti: 600, costo: 1000, procedimento: 2000 } as const;

const testoNumero = (n: number) => String(Math.round(n * 100) / 100).replace(".", ",");
const numero = (t: string): number | undefined => {
  const s = t.trim().replace(",", ".");
  if (s === "") return undefined;
  const n = Number(s);
  return Number.isFinite(n) ? n : undefined;
};

/** Un pasto già nel piano, pronto da modificare nel modulo. */
export function daPasto(p: Pasto): CampiPasto {
  return {
    tipo: p.tipo, nome: p.nome,
    ingredienti: p.ingredienti.length ? p.ingredienti.map((i) => ({ nome: i.nome, grammi: testoNumero(i.grammi) })) : [{ nome: "", grammi: "" }],
    proteine: testoNumero(p.proteine), carboidrati: testoNumero(p.carboidrati), grassi: testoNumero(p.grassi),
    minuti: testoNumero(p.minuti), costoEuro: testoNumero(p.costoEuro), procedimento: p.procedimento,
  };
}

/** Modulo vuoto per un pasto nuovo. */
export const pastoVuoto = (tipo: string): CampiPasto => ({
  tipo, nome: "", ingredienti: [{ nome: "", grammi: "" }], proteine: "0", carboidrati: "0", grassi: "0", minuti: "10", costoEuro: "0", procedimento: "",
});

/** Calorie dai macro, con la stessa regola che si chiede all'IA: 4 kcal per grammo di proteine e carboidrati, 9 per i grassi. */
export const kcalDaMacro = (p: number, c: number, g: number) => Math.round(4 * p + 4 * c + 9 * g);

/** Controlla il modulo; se è tutto a posto restituisce il pasto (segnato come dell'utente). */
export function validaPasto(c: CampiPasto): { pasto?: Pasto; errori: Errori } {
  const errori: Errori = {};
  if (!(TIPI_PASTO as readonly string[]).includes(c.tipo)) errori.tipo = "Scegli il tipo di pasto.";

  const nome = c.nome.trim().replace(/\s+/g, " ");
  if (!nome) errori.nome = "Scrivi il nome del pasto.";
  else if (nome.length > LIMITI.nome) errori.nome = `Il nome può avere al massimo ${LIMITI.nome} caratteri.`;

  const ingredienti: Pasto["ingredienti"] = [];
  const righe = c.ingredienti.filter((i) => i.nome.trim() || i.grammi.trim()); // le righe vuote si ignorano
  for (const i of righe) {
    const g = numero(i.grammi), n = i.nome.trim().replace(/\s+/g, " ");
    if (!n || g === undefined) { errori.ingredienti = "Ogni ingrediente ha bisogno di un nome e di una quantità in grammi."; break; }
    if (n.length > LIMITI.ingrediente) { errori.ingredienti = `Il nome di un ingrediente può avere al massimo ${LIMITI.ingrediente} caratteri.`; break; }
    if (!(g > 0) || g > LIMITI.grammi) { errori.ingredienti = `Le quantità vanno da 1 a ${LIMITI.grammi} grammi.`; break; }
    ingredienti.push({ nome: n, grammi: Math.round(g * 10) / 10 });
  }
  if (!errori.ingredienti && ingredienti.length === 0) errori.ingredienti = "Aggiungi almeno un ingrediente.";
  if (!errori.ingredienti && ingredienti.length > LIMITI.ingredienti) errori.ingredienti = `Al massimo ${LIMITI.ingredienti} ingredienti.`;

  const campo = (k: "proteine" | "carboidrati" | "grassi" | "minuti" | "costoEuro", max: number, etichetta: string): number | undefined => {
    const n = numero(c[k]);
    if (n === undefined) { errori[k] = `Scrivi ${etichetta} (anche 0).`; return undefined; }
    if (n < 0 || n > max) { errori[k] = `Il valore deve essere tra 0 e ${max}.`; return undefined; }
    return n;
  };
  const proteine = campo("proteine", LIMITI.macro, "le proteine"), carboidrati = campo("carboidrati", LIMITI.macro, "i carboidrati"), grassi = campo("grassi", LIMITI.macro, "i grassi");
  const minuti = campo("minuti", LIMITI.minuti, "i minuti");
  const costo = campo("costoEuro", LIMITI.costo, "il costo");

  const procedimento = c.procedimento.trim();
  if (procedimento.length > LIMITI.procedimento) errori.procedimento = `Il procedimento può avere al massimo ${LIMITI.procedimento} caratteri.`;

  if (Object.keys(errori).length || proteine === undefined || carboidrati === undefined || grassi === undefined || minuti === undefined || costo === undefined) return { errori };
  const r1 = (n: number) => Math.round(n * 10) / 10;
  return {
    errori,
    pasto: {
      tipo: c.tipo, nome, ingredienti,
      kcal: kcalDaMacro(proteine, carboidrati, grassi), proteine: r1(proteine), carboidrati: r1(carboidrati), grassi: r1(grassi),
      minuti: Math.round(minuti), costoEuro: Math.round(costo * 100) / 100, procedimento, manuale: true,
    },
  };
}

// ---------- Operazioni sul piano (non modificano l'originale) ----------

/** Aggiunge un pasto a un giorno, nella posizione giusta della giornata (colazione, spuntino, pranzo, merenda, cena). */
export function aggiungiPasto(piano: Piano, giorno: number, pasto: Pasto): Piano {
  const g = piano.giorni[giorno];
  if (!g) throw new RangeError("Giorno inesistente");
  const ordine = (t: string) => (TIPI_PASTO as readonly string[]).indexOf(t);
  let pos = g.pasti.length;
  while (pos > 0 && ordine(g.pasti[pos - 1].tipo) > ordine(pasto.tipo)) pos--; // dopo gli altri pasti dello stesso tipo
  return { giorni: piano.giorni.map((x, i) => (i !== giorno ? x : { ...x, pasti: [...x.pasti.slice(0, pos), pasto, ...x.pasti.slice(pos)] })) };
}

/** Toglie un pasto scritto o modificato dall'utente; i pasti dell'app si sostituiscono con «Cambia pasto». */
export function togliPastoDelUtente(piano: Piano, giorno: number, indice: number): Piano {
  const p = piano.giorni[giorno]?.pasti[indice];
  if (!p) throw new RangeError("Pasto inesistente");
  if (!p.manuale) throw new Error("Si possono togliere solo i pasti scritti o modificati da te");
  return { giorni: piano.giorni.map((g, i) => (i !== giorno ? g : { ...g, pasti: g.pasti.filter((_, k) => k !== indice) })) };
}

/** Tipo di pasto proposto per un pasto nuovo: il primo che quel giorno non c'è ancora. */
export function tipoProposto(piano: Piano, giorno: number): string {
  const presenti = new Set(piano.giorni[giorno]?.pasti.map((p) => p.tipo));
  return TIPI_PASTO.find((t) => !presenti.has(t)) ?? "spuntino";
}
