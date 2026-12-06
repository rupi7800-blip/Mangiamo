import type { Piano } from "./schema";

export const STAGIONI = ["primavera", "estate", "autunno", "inverno"] as const;
export type Stagione = (typeof STAGIONI)[number];
export const ZONE = ["nord", "centro", "sud-isole"] as const;
export type Zona = (typeof ZONE)[number];

export const NOME_ZONA: Record<Zona, string> = { nord: "Nord Italia", centro: "Centro Italia", "sud-isole": "Sud Italia e isole" };

/** Stagione di una data (calendario meteorologico: marzo-maggio primavera, giugno-agosto estate, settembre-novembre autunno). */
export function stagioneCorrente(d: Date = new Date()): Stagione {
  const m = d.getMonth() + 1;
  return m >= 3 && m <= 5 ? "primavera" : m >= 6 && m <= 8 ? "estate" : m >= 9 && m <= 11 ? "autunno" : "inverno";
}

type Prodotto = { nome: string; cerca: RegExp; quando: Stagione[]; solo?: Zona[]; extra?: Partial<Record<Zona, Stagione[]>> };
const P = (nome: string, cerca: RegExp, quando: Stagione[], extra?: Prodotto["extra"]): Prodotto => ({ nome, cerca, quando, extra });

/** Frutta e verdura fresche: in quali stagioni si trovano di stagione in Italia. `extra` allarga la stagione per una zona (il Sud anticipa). */
export const FRUTTA: Prodotto[] = [
  P("mele", /\bmel[ae]\b/i, ["autunno", "inverno"]),
  P("pere", /\bper[ae]\b/i, ["autunno", "inverno"]),
  P("arance", /\baranc/i, ["inverno"], { "sud-isole": ["primavera"] }),
  P("mandarini e clementine", /\b(mandarin|clementin)/i, ["autunno", "inverno"]),
  P("limoni", /\blimon/i, ["inverno", "primavera"]),
  P("pompelmi", /\bpompelm/i, ["inverno"]),
  P("kiwi", /\bkiwi\b/i, ["autunno", "inverno", "primavera"]),
  P("fragole", /\bfragol/i, ["primavera"]),
  P("ciliegie", /\bciliegi/i, ["primavera", "estate"]),
  P("albicocche", /\balbicocc/i, ["estate"]),
  P("pesche e nettarine", /\b(pesch[ae]|nettarin)/i, ["estate"]),
  P("susine e prugne", /\b(susin|prugn)/i, ["estate"]),
  P("meloni", /\bmelon[ei]\b/i, ["estate"]),
  P("angurie", /\b(anguri[ae]|cocomer)/i, ["estate"]),
  P("fichi", /\bfich[ie]\b/i, ["estate", "autunno"]),
  P("uva", /\buva\b/i, ["autunno"]),
  P("cachi", /\bcach[ie]\b/i, ["autunno"]),
  P("melagrane", /\bmelagran/i, ["autunno", "inverno"]),
  P("castagne", /\bcastagn/i, ["autunno"]),
  P("frutti di bosco", /\b(lampon|mirtill|more\b|ribes)/i, ["estate"]),
];
export const VERDURA: Prodotto[] = [
  P("pomodori", /\bpomodor/i, ["estate"], { "sud-isole": ["primavera"] }),
  P("zucchine", /\bzucchin/i, ["primavera", "estate"]),
  P("melanzane", /\bmelanzan/i, ["estate"]),
  P("peperoni", /\bpeperon/i, ["estate"]),
  P("cetrioli", /\bcetriol/i, ["estate"]),
  P("fagiolini", /\bfagiolin/i, ["estate"]),
  P("asparagi", /\basparag/i, ["primavera"]),
  P("carciofi", /\bcarciof/i, ["inverno", "primavera"]),
  P("spinaci", /\bspinac/i, ["autunno", "inverno", "primavera"]),
  P("zucca", /\bzucca\b/i, ["autunno", "inverno"]),
  P("broccoli", /\bbroccol/i, ["autunno", "inverno"]),
  P("cavolfiore", /\bcavolfior/i, ["autunno", "inverno"]),
  P("cavoli e verza", /\b(cavol[oi]\b|verza)/i, ["autunno", "inverno"]),
  P("radicchio", /\bradicchi/i, ["autunno", "inverno"]),
  P("finocchi", /\bfinocch/i, ["autunno", "inverno"]),
  P("cime di rapa", /\bcime di rapa/i, ["inverno"]),
  P("funghi porcini", /\bporcin/i, ["autunno"]),
];

/** Forme conservate o lavorate: non sono prodotti freschi, quindi non sono vincolate alla stagione. */
const LAVORATI = /\b(secc[hoaie]|pelat|passata|concentrat|conserv|surgelat|sciropp|essicc|scatola|marmellat|succo|confettur|farina|salsa|polpa|sott'?olio|sottaceti|disidrat|frullat|puree|purè)/i;

const disponibile = (p: Prodotto, s: Stagione, z?: Zona) => p.quando.includes(s) || (z ? p.extra?.[z]?.includes(s) ?? false : false);

/** Frutta e verdura di stagione, per zona. */
export function prodottiDiStagione(s: Stagione, z?: Zona): { frutta: string[]; verdura: string[] } {
  const f = (l: Prodotto[]) => l.filter((p) => disponibile(p, s, z)).map((p) => p.nome);
  return { frutta: f(FRUTTA), verdura: f(VERDURA) };
}

/** Se il testo (nome di un alimento o di un prodotto) è frutta o verdura fresca di cui si conosce la stagione: quando è di stagione. null se non lo è o se è un prodotto lavorato. */
export function stagioniDi(testo: string, z?: Zona): { nome: string; stagioni: Stagione[] } | null {
  if (!testo.trim() || LAVORATI.test(testo)) return null;
  const p = [...FRUTTA, ...VERDURA].find((x) => x.cerca.test(testo));
  if (!p) return null;
  return { nome: p.nome, stagioni: STAGIONI.filter((s) => disponibile(p, s, z)) };
}

/** Frase per l'IA: stagione, zona, cosa usare e cosa evitare. Vuota se la scelta di stagione non è attiva. */
export function regolaStagione(o: { soloStagione?: boolean; stagione?: Stagione; zona?: Zona }): string {
  if (!o.soloStagione || !o.stagione) return "";
  const { frutta, verdura } = prodottiDiStagione(o.stagione, o.zona);
  const fuori = [...FRUTTA, ...VERDURA].filter((p) => !disponibile(p, o.stagione!, o.zona)).map((p) => p.nome);
  const dove = o.zona ? `, zona: ${NOME_ZONA[o.zona]}` : "";
  return `PRODOTTI DI STAGIONE (condizione non negoziabile): stagione ${o.stagione}${dove}. Usa SOLO frutta e verdura fresche di stagione, per esempio frutta: ${frutta.join(", ") || "nessuna tipica"}; verdura: ${verdura.join(", ")}. ` +
    `Scegli anche altri prodotti freschi della stagione e della zona, tipici della cucina italiana. NON usare frutta e verdura fresche fuori stagione (per esempio ${fuori.slice(0, 12).join(", ")}). ` +
    "Cereali, legumi, carne, pesce, uova, latticini, frutta secca, conserve, surgelati e verdure sempre disponibili (carote, cipolle, patate, sedano, insalate) non hanno limiti.";
}

/** Ingredienti freschi fuori stagione trovati nel piano (per pasto), per il controllo dopo la risposta dell'IA. */
export function fuoriStagione(piano: Piano, o: { soloStagione?: boolean; stagione?: Stagione; zona?: Zona }): { dove: string; prodotto: string }[] {
  if (!o.soloStagione || !o.stagione) return [];
  const r: { dove: string; prodotto: string }[] = [];
  for (const g of piano.giorni) for (const p of g.pasti) {
    if (p.manuale) continue;
    const visti = new Set<string>();
    for (const i of p.ingredienti) {
      if (LAVORATI.test(i.nome)) continue;
      const x = [...FRUTTA, ...VERDURA].find((pr) => pr.cerca.test(i.nome));
      if (x && !disponibile(x, o.stagione, o.zona) && !visti.has(x.nome)) { visti.add(x.nome); r.push({ dove: `${g.nome} ${p.tipo}`, prodotto: x.nome }); }
    }
  }
  return r;
}
