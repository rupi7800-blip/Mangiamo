import type { Piano } from "./schema";
import { chiaveAlimento, firmaNome, gruppoDiNome, normalizzaCategoria } from "./qualita";

type Pasto = Piano["giorni"][0]["pasti"][0];

/** Quanti piatti degli ultimi piani si ricordano per non riproporli. */
export const MAX_STORICO = 60;
export const MAX_NOME_STORICO = 120;

/** Ingredienti e stili meno battuti: ogni piano ne riceve alcuni a caso, per spingere l'IA fuori dalle solite abitudini. */
export const SPUNTI = [
  "cucina ligure (focaccia, trofie, verdure ripiene)", "cucina siciliana (pasta con le sarde, caponata, cous cous)", "cucina del Nord (polenta, risotti, zuppe d'orzo)",
  "cucina pugliese (orecchiette, cime di rapa, fave)", "cucina toscana (ribollita, farro, fagioli)", "cucina romana (cacio e pepe leggera, carciofi, stracciatella)",
  "piatti unici in insalata (farro, orzo, miglio, quinoa)", "zuppe e vellutate", "piatti al forno e al cartoccio", "piatti in padella veloci con verdure di stagione",
  "cereali meno usati (farro, orzo, miglio, grano saraceno, couscous integrale)", "pesci meno usati (sgombro, merluzzo, nasello, trota, sogliola, polpo)",
  "legumi diversi (lenticchie rosse, cannellini, borlotti, ceci, fave, piselli, lupini)", "verdure meno usate (cavolfiore, finocchi, bietole, cime di rapa, radicchio, topinambur)",
  "carni bianche e magre diverse (coniglio, tacchino, pollo, vitello)", "colazioni diverse (porridge, pane e ricotta, yogurt e cereali, uova, crema di avena)",
] as const;

/** Qualche spunto a caso, senza ripetizioni. `rand` permette di avere un risultato prevedibile nei test. */
export function scegliSpunti(n = 4, rand: () => number = Math.random): string[] {
  const pool = [...SPUNTI];
  const scelti: string[] = [];
  while (scelti.length < n && pool.length) scelti.push(pool.splice(Math.floor(rand() * pool.length), 1)[0]);
  return scelti;
}

/** Nome del piatto con gli ingredienti principali: «Pollo al limone (pollo, riso)». */
const voce = (p: Pasto) => {
  const principali = [...new Set(p.ingredienti.filter((i) => chiaveAlimento(i) && (gruppoDiNome(i.nome, i.categoria) || ["cereali", "tuberi", "verdura"].includes(normalizzaCategoria(i.categoria) ?? ""))).map((i) => i.nome.trim().toLowerCase()))].slice(0, 3);
  return `${p.nome.trim()}${principali.length ? ` (${principali.join(", ")})` : ""}`.slice(0, MAX_NOME_STORICO);
};

/** Pulisce l'elenco salvato. */
export function pulisciStorico(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.trim() !== "").map((x) => x.slice(0, MAX_NOME_STORICO)).slice(-MAX_STORICO) : [];
}

/**
 * Aggiunge al ricordo i piatti di un piano appena creato (tranne quelli scritti dall'utente).
 * Si ricordano gli ultimi, così le settimane successive cambiano davvero.
 */
export function ricordaPiano(storico: string[], piano: Piano): string[] {
  const nuovi = piano.giorni.flatMap((g) => g.pasti.filter((p) => !p.manuale).map(voce));
  return [...new Set([...pulisciStorico(storico), ...nuovi])].slice(-MAX_STORICO);
}

/** Nome del piatto senza gli ingredienti tra parentesi. */
const soloNome = (v: string) => v.replace(/\s*\([^)]*\)\s*$/, "");

/** Pasti del piano già proposti nei piani precedenti (stesso piatto, a meno di parole di legame). */
export function giaProposti(piano: Piano, recenti: string[]): { dove: string; nome: string }[] {
  const firme = new Set(recenti.map((r) => firmaNome({ nome: soloNome(r) } as Pasto)).filter(Boolean));
  const fuori: { dove: string; nome: string }[] = [];
  for (const g of piano.giorni) for (const p of g.pasti) {
    if (!p.manuale && firme.has(firmaNome(p))) fuori.push({ dove: `${g.nome} ${p.tipo}`, nome: p.nome });
  }
  return fuori;
}

/** Alimenti che non fanno colazione o dispensa fissa: ripeterli spesso è normale (latte, pane, yogurt…). */
const COMUNI = ["latte", "pane", "yogurt", "olio", "frutta", "acqua", "caffe", "te", "miele"];

/**
 * Ingredienti principali usati troppe volte nella settimana. Soglie per 7 giorni (si adattano ai giorni del piano):
 * una fonte proteica precisa al massimo 2 volte, pasta e riso 3, ogni altro ingrediente 4 (questi ultimi sono solo un'indicazione: `principale` è falso). Condimenti, alimenti comuni e pasti dell'utente esclusi.
 */
export function ingredientiTroppoRipetuti(piano: Piano): { alimento: string; volte: number; massimo: number; principale: boolean }[] {
  const giorni = piano.giorni.length || 1;
  const scala = (base: number) => Math.max(base <= 2 ? 1 : 2, Math.ceil((base * giorni) / 7));
  const conta = new Map<string, { volte: number; massimo: number; principale: boolean }>();
  for (const g of piano.giorni) for (const p of g.pasti) {
    if (p.manuale) continue;
    const visti = new Set<string>();
    for (const i of p.ingredienti) {
      const a = chiaveAlimento(i);
      if (!a || COMUNI.some((c) => a === c || a.startsWith(`${c} `))) continue;
      const gruppo = gruppoDiNome(i.nome, i.categoria);
      const cat = normalizzaCategoria(i.categoria);
      const proteina = cat === "carne" || cat === "pesce" || cat === "legumi" || cat === "uova";
      const [chiave, base] = gruppo === "pasta" || gruppo === "riso" ? [gruppo, 3] : proteina ? [a, 2] : [a, 4];
      if (visti.has(chiave)) continue;
      visti.add(chiave);
      const x = conta.get(chiave) ?? { volte: 0, massimo: scala(base), principale: proteina || base === 3 };
      x.volte++; conta.set(chiave, x);
    }
  }
  return [...conta].filter(([, v]) => v.volte > v.massimo).map(([alimento, v]) => ({ alimento, ...v })).sort((a, b) => Number(b.principale) - Number(a.principale) || b.volte - a.volte);
}

/**
 * Ingredienti (verdure comprese) che tornano in 3 o più giorni di fila: il piano deve cambiare da un giorno all'altro.
 * Condimenti, alimenti comuni e pasti dell'utente esclusi.
 */
export function ingredientiDiFila(piano: Piano): { alimento: string; giorni: string[] }[] {
  const perAlimento = new Map<string, boolean[]>();
  piano.giorni.forEach((g, n) => {
    for (const p of g.pasti) {
      if (p.manuale) continue;
      for (const i of p.ingredienti) {
        const a = chiaveAlimento(i);
        if (!a || COMUNI.some((c) => a === c || a.startsWith(`${c} `))) continue;
        const v = perAlimento.get(a) ?? new Array<boolean>(piano.giorni.length).fill(false);
        v[n] = true; perAlimento.set(a, v);
      }
    }
  });
  const fuori: { alimento: string; giorni: string[] }[] = [];
  for (const [alimento, v] of perAlimento) {
    let inizio = 0;
    for (let n = 0; n <= v.length; n++) {
      if (n < v.length && v[n]) continue;
      if (n - inizio >= 3) { fuori.push({ alimento, giorni: piano.giorni.slice(inizio, n).map((g) => g.nome) }); }
      inizio = n + 1;
    }
  }
  return fuori.sort((a, b) => b.giorni.length - a.giorni.length);
}
