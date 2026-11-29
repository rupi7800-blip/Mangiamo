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
    const kcal = g.pasti.reduce((a, p) => a + p.kcal, 0);
    if (o.kcalGiorno > 0 && Math.abs(kcal - o.kcalGiorno) / o.kcalGiorno > 0.25)
      r.push({ gravita: "attenzione", testo: `${g.nome}: ${Math.round(kcal)} kcal contro circa ${Math.round(o.kcalGiorno)} previste.` });
  }
  for (const [nome, n] of nomi) if (n > 2) r.push({ gravita: "info", testo: `«${nome}» compare ${n} volte nel piano.` });
  return r;
}
