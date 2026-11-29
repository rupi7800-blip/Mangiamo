import type { Piano } from "./schema";

/** Gruppi alimentari ammessi per la "categoria" di ogni ingrediente (la richiesta all'IA li elenca). */
export const CATEGORIE = ["carne", "pesce", "uova", "legumi", "latticini", "cereali", "tuberi", "verdura", "frutta", "frutta secca", "olio", "altro"] as const;
export const FONTI_PROTEICHE = ["carne", "pesce", "uova", "legumi"] as const;

const SINONIMI: Record<string, string> = {
  legume: "legumi", verdure: "verdura", ortaggi: "verdura", ortaggio: "verdura", formaggi: "latticini", formaggio: "latticini", latticino: "latticini",
  cereale: "cereali", pasta: "cereali", riso: "cereali", pane: "cereali", patate: "tuberi", patata: "tuberi", "frutta secca": "frutta secca", noci: "frutta secca",
  grassi: "olio", salumi: "carne", pollame: "carne", "uovo": "uova",
};
export const normalizzaCategoria = (c?: string): string | undefined => {
  const x = (c ?? "").trim().toLowerCase();
  return x ? SINONIMI[x] ?? x : undefined;
};

/** Parole che nel nome di un piatto indicano un ingrediente proteico preciso: deve esserci tra gli ingredienti. */
const PAROLE_PROTEICHE = [
  "pollo", "tacchino", "manzo", "vitello", "maiale", "agnello", "coniglio", "bresaola", "prosciutto", "salsiccia", "hamburger",
  "salmone", "branzino", "merluzzo", "tonno", "orata", "spigola", "sgombro", "gamberi", "vongole", "cozze", "trota", "nasello", "platessa", "calamari", "polpo", "pesce spada",
  "ceci", "lenticchie", "fagioli", "piselli", "fave", "soia", "tofu", "tempeh", "seitan",
  "uova", "frittata", "mozzarella", "ricotta", "parmigiano", "feta",
];

type Pasto = Piano["giorni"][0]["pasti"][0];
export type Rilievo = { gravita: "attenzione" | "grave" | "info"; testo: string };

const categorie = (p: Pasto) => new Set(p.ingredienti.map((i) => normalizzaCategoria(i.categoria)).filter((c): c is string => !!c));
const testoIngredienti = (p: Pasto) => p.ingredienti.map((i) => `${i.nome} ${i.categoria ?? ""}`.toLowerCase()).join(" | ");
const principale = (tipo: string) => tipo === "pranzo" || tipo === "cena";

/** Piatti che non stanno in piedi, uno per uno. Si ignorano i pasti scritti dall'utente: li ha voluti lui. */
export function valutaPasto(p: Pasto, giorno: string): Rilievo[] {
  if (p.manuale) return [];
  const r: Rilievo[] = [];
  const dove = `${giorno}, ${p.tipo}: «${p.nome}»`;
  const cat = categorie(p);
  const fonti = FONTI_PROTEICHE.filter((f) => cat.has(f));

  if (principale(p.tipo) && cat.size > 0) {
    const mescolate = fonti.includes("carne") ? fonti.length >= 2 : fonti.length >= 3;
    if (mescolate) r.push({ gravita: "attenzione", testo: `${dove} unisce ${fonti.join(" e ")}: un piatto sensato ha una sola fonte proteica principale.` });
    if (fonti.length === 0 && !cat.has("latticini")) r.push({ gravita: "attenzione", testo: `${dove} non ha una fonte di proteine (carne, pesce, uova, legumi o latticini).` });
    if (!cat.has("verdura")) r.push({ gravita: "info", testo: `${dove} non ha verdure.` });
  }

  // Il nome del piatto deve dire la verità: ogni ingrediente proteico citato nel nome c'è nella lista.
  const nome = p.nome.toLowerCase(), ingr = testoIngredienti(p);
  const citati = PAROLE_PROTEICHE.filter((w) => new RegExp(`(^|[^a-zà-ù])${w}([^a-zà-ù]|$)`).test(nome));
  const mancanti = citati.filter((w) => !ingr.includes(w) && !(w === "frittata" && ingr.includes("uova")));
  if (p.ingredienti.length && mancanti.length)
    r.push({ gravita: "attenzione", testo: `${dove} cita ${mancanti.join(", ")} ma tra gli ingredienti non c'è.` });
  return r;
}

type Giorno = Piano["giorni"][0];

/** Condimenti e aromi: ripeterli nello stesso giorno non conta (olio, sale, spezie, limone…). */
const CONDIMENTI = ["olio", "sale", "pepe", "spezie", "spezi", "erbe", "aromi", "aceto", "limone", "succo", "aglio", "cipolla", "prezzemolo", "basilico", "origano", "rosmarino", "salvia", "curcuma", "zenzero", "brodo", "acqua", "peperoncino", "miele", "zucchero"];
/** Nome normalizzato dell'alimento di un ingrediente; null per i condimenti. */
export const chiaveAlimento = (i: Pasto["ingredienti"][0]): string | null => {
  const nome = i.nome.trim().toLowerCase();
  if (!nome || normalizzaCategoria(i.categoria) === "olio" || CONDIMENTI.includes(nome.split(/\s+/)[0])) return null;
  return nome === "uovo" ? "uova" : nome;
};
export const alimentiDelPasto = (p: Pasto): Set<string> => new Set(p.ingredienti.map(chiaveAlimento).filter((x): x is string => !!x));
/** Quanti alimenti (non condimenti) un piatto ha in comune con altri pasti. */
export const alimentiInComune = (p: Pasto, altri: Pasto[]): number => {
  const mio = alimentiDelPasto(p);
  const loro = new Set(altri.flatMap((x) => [...alimentiDelPasto(x)]));
  return [...mio].filter((a) => loro.has(a)).length;
};

/** Quanti alimenti proteici (carne, pesce, uova, legumi) un piatto ha in comune con altri pasti. */
export const proteineInComune = (p: Pasto, altri: Pasto[]): number => {
  const proteine = (x: Pasto) => new Set(x.ingredienti.filter((i) => (FONTI_PROTEICHE as readonly string[]).includes(normalizzaCategoria(i.categoria) ?? "")).map(chiaveAlimento).filter((a): a is string => !!a));
  const loro = new Set(altri.flatMap((x) => [...proteine(x)]));
  return [...proteine(p)].filter((a) => loro.has(a)).length;
};

/**
 * Alimenti uguali in più pasti dello stesso giorno (condimenti e pasti scritti dall'utente esclusi).
 * `proteico`: carne, pesce, uova o legumi, i più importanti da non ripetere.
 */
export function alimentiRipetuti(g: Giorno): { alimento: string; pasti: string[]; proteico: boolean }[] {
  const mappa = new Map<string, { pasti: Set<number>; proteico: boolean }>();
  g.pasti.forEach((p, idx) => {
    if (p.manuale) return;
    for (const ing of p.ingredienti) {
      const a = chiaveAlimento(ing);
      if (!a) continue;
      const v = mappa.get(a) ?? { pasti: new Set<number>(), proteico: false };
      v.pasti.add(idx);
      if ((FONTI_PROTEICHE as readonly string[]).includes(normalizzaCategoria(ing.categoria) ?? "")) v.proteico = true;
      mappa.set(a, v);
    }
  });
  return [...mappa].filter(([, v]) => v.pasti.size > 1).map(([alimento, v]) => ({ alimento, pasti: [...v.pasti].map((i) => g.pasti[i].tipo), proteico: v.proteico }));
}

const VIETATI: Record<string, string[]> = { vegetariana: ["carne", "pesce"], vegana: ["carne", "pesce", "uova", "latticini"] };

/** Controlli di qualità sull'intero piano: piatti, dieta, calorie di ogni giorno, ripetizioni. */
export function valutaQualita(piano: Piano, o: { alimentazione: string; kcalGiorno: number }): Rilievo[] {
  const r: Rilievo[] = [];
  const vietate = VIETATI[o.alimentazione] ?? [];
  const nomi = new Map<string, number>();
  for (const g of piano.giorni) {
    for (const p of g.pasti) {
      r.push(...valutaPasto(p, g.nome));
      if (!p.manuale) {
        const violate = vietate.filter((v) => categorie(p).has(v));
        if (violate.length) r.push({ gravita: "grave", testo: `${g.nome}, ${p.tipo}: «${p.nome}» contiene ${violate.join(" e ")}, non ammessi nell'alimentazione ${o.alimentazione}.` });
      }
      const k = p.nome.trim().toLowerCase();
      nomi.set(k, (nomi.get(k) ?? 0) + 1);
    }
    for (const x of alimentiRipetuti(g).filter((y) => y.proteico))
      r.push({ gravita: "attenzione", testo: `${g.nome}: «${x.alimento}» compare in più pasti dello stesso giorno (${x.pasti.join(", ")}): meglio alimenti diversi.` });
    const kcal = g.pasti.reduce((a, p) => a + p.kcal, 0);
    if (o.kcalGiorno > 0 && Math.abs(kcal - o.kcalGiorno) / o.kcalGiorno > 0.25)
      r.push({ gravita: "attenzione", testo: `${g.nome}: ${Math.round(kcal)} kcal contro circa ${Math.round(o.kcalGiorno)} previste.` });
  }
  const altri = piano.giorni.flatMap((g) => alimentiRipetuti(g).filter((y) => !y.proteico).map((y) => `${g.nome} ${y.alimento}`));
  if (altri.length) r.push({ gravita: "info", testo: `Alimenti ripetuti nello stesso giorno: ${altri.slice(0, 6).join("; ")}${altri.length > 6 ? "…" : ""}.` });
  for (const [nome, n] of nomi) if (n > 2) r.push({ gravita: "info", testo: `«${nome}» compare ${n} volte nel piano.` });
  return r;
}
