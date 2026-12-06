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

export const PAROLE_FORMAGGI = ["formagg", "mozzarella", "ricotta", "feta", "parmigian", "grana", "pecorino", "scamorza", "provola", "stracchino", "burrata", "gorgonzola", "asiago", "caprino", "mascarpone", "emmental", "fontina", "taleggio", "fiocchi di latte", "primosale", "halloumi", "cottage"];
const NOMI_CARNE = ["pollo", "tacchino", "manzo", "vitello", "maiale", "agnello", "coniglio", "bresaola", "prosciutto", "salsiccia", "hamburger", "bistecca", "carne", "salume", "speck", "anatra", "cavallo", "lonza", "arrosto"];
const NOMI_PESCE = ["pesce", "salmone", "branzino", "merluzzo", "orata", "spigola", "sgombro", "trota", "nasello", "platessa", "sogliola", "gamberi", "calamari", "polpo", "seppie", "vongole", "cozze", "dentice", "cernia", "baccalà", "stoccafisso"];
const NOMI_LEGUMI = ["legum", "ceci", "lenticchie", "fagioli", "piselli", "fave", "soia", "tofu", "tempeh", "lupini", "edamame", "borlotti", "cannellini"];
const NOMI_PASTA = ["pasta", "spaghetti", "penne", "fusilli", "rigatoni", "tagliatelle", "tortellini", "orecchiette", "farfalle", "maccheroni", "linguine", "lasagne"];
const SCATOLA = ["scatola", "al naturale", "sott'olio", "sottolio", "sardine", "acciughe", "alici"];

/**
 * Gruppo di alimenti che non va ripetuto nello stesso giorno: carne, pesce, pesce in scatola (tonno compreso), riso, pasta, formaggio, legumi.
 * null per tutto il resto.
 */
export function gruppoDiNome(nomeIn: string, categoriaIn?: string): string | null {
  const nome = nomeIn.trim().toLowerCase(), cat = normalizzaCategoria(categoriaIn);
  if (!nome || /^(latte|yogurt|bevanda|crema|farina|olio)/.test(nome)) return null;
  const ha = (lista: string[]) => lista.some((w) => new RegExp(`(^|[^a-zà-ù])${w}`).test(nome));
  const inScatola = ha(SCATOLA) || (ha(["tonno"]) && !nome.includes("fresco"));
  if (inScatola && (ha(["tonno", "sgombro", "sardine", "acciughe", "alici", "pesce"]) || cat === "pesce")) return "pesce in scatola";
  if (cat === "pesce" || ha(NOMI_PESCE)) return "pesce";
  if (cat === "carne" || ha(NOMI_CARNE)) return "carne";
  if (cat === "legumi" || ha(NOMI_LEGUMI)) return "legumi";
  if (ha(["riso", "risotto"])) return "riso";
  if (ha(NOMI_PASTA)) return "pasta";
  if (ha(PAROLE_FORMAGGI)) return "formaggio";
  return null;
}

/** Nome normalizzato dell'alimento di un ingrediente; null per i condimenti. */
export const chiaveAlimento = (i: Pasto["ingredienti"][0]): string | null => {
  const nome = i.nome.trim().toLowerCase();
  if (!nome || normalizzaCategoria(i.categoria) === "olio" || CONDIMENTI.includes(nome.split(/\s+/)[0])) return null;
  return nome === "uovo" ? "uova" : nome;
};
/** Chiave con cui si cercano le ripetizioni: il gruppo (carne, riso…) se c'è, altrimenti il nome dell'alimento. */
const chiaveRipetizione = (i: Pasto["ingredienti"][0]): string | null => {
  const a = chiaveAlimento(i);
  return a ? gruppoDiNome(i.nome, i.categoria) ?? a : null;
};
export const alimentiDelPasto = (p: Pasto): Set<string> => new Set(p.ingredienti.map(chiaveRipetizione).filter((x): x is string => !!x));
/** Quanti alimenti (o gruppi) un piatto ha in comune con altri pasti. */
export const alimentiInComune = (p: Pasto, altri: Pasto[]): number => {
  const mio = alimentiDelPasto(p);
  const loro = new Set(altri.flatMap((x) => [...alimentiDelPasto(x)]));
  return [...mio].filter((a) => loro.has(a)).length;
};
const gruppiDelPasto = (p: Pasto): Set<string> => new Set(p.ingredienti.map((i) => (chiaveAlimento(i) ? gruppoDiNome(i.nome, i.categoria) : null)).filter((x): x is string => !!x));
/** Nomi degli ingredienti principali di un piatto (quelli che appartengono a un gruppo: pollo, ceci, riso…). */
export const nomiDiGruppo = (p: Pasto): string[] => p.ingredienti.filter((i) => chiaveAlimento(i) && gruppoDiNome(i.nome, i.categoria)).map((i) => i.nome.trim().toLowerCase());
/** Quante volte, nei pasti dati, compaiono gli ingredienti principali di un piatto: più è basso, più il piatto porta varietà. */
export const usoIngredientiPrincipali = (p: Pasto, nelPiano: Pasto[]): number => {
  const uso = new Map<string, number>();
  for (const x of nelPiano) for (const n of nomiDiGruppo(x)) uso.set(n, (uso.get(n) ?? 0) + 1);
  return nomiDiGruppo(p).reduce((t, n) => t + (uso.get(n) ?? 0), 0);
};
/** Quanti gruppi (carne, pesce, riso, pasta, formaggio, legumi, pesce in scatola) un piatto ha in comune con altri pasti. */
export const gruppiInComune = (p: Pasto, altri: Pasto[]): number => {
  const loro = new Set(altri.flatMap((x) => [...gruppiDelPasto(x)]));
  return [...gruppiDelPasto(p)].filter((a) => loro.has(a)).length;
};

/**
 * Alimenti ripetuti in più pasti dello stesso giorno (condimenti e pasti scritti dall'utente esclusi).
 * `gruppo`: carne, pesce, pesce in scatola, riso, pasta, formaggio o legumi, che non vanno MAI ripetuti nello stesso giorno (anche con alimenti diversi dello stesso gruppo, per esempio pollo e manzo).
 */
export function alimentiRipetuti(g: Giorno): { alimento: string; pasti: string[]; gruppo: boolean }[] {
  const mappa = new Map<string, { pasti: Set<number>; gruppo: boolean }>();
  g.pasti.forEach((p, idx) => {
    if (p.manuale) return;
    for (const ing of p.ingredienti) {
      const a = chiaveRipetizione(ing);
      if (!a) continue;
      const v = mappa.get(a) ?? { pasti: new Set<number>(), gruppo: gruppoDiNome(ing.nome, ing.categoria) !== null };
      v.pasti.add(idx);
      mappa.set(a, v);
    }
  });
  return [...mappa].filter(([, v]) => v.pasti.size > 1).map(([alimento, v]) => ({ alimento, pasti: [...v.pasti].map((i) => g.pasti[i].tipo), gruppo: v.gruppo }));
}

const PAROLE_VUOTE = new Set(["con", "e", "ed", "di", "al", "alla", "allo", "ai", "agli", "alle", "in", "a", "la", "il", "lo", "le", "i", "gli", "un", "una", "del", "della", "dei", "delle", "da", "su", "per"]);
/** Il nome del piatto ridotto alle parole che contano, in ordine alfabetico: «Riso con lenticchie e verdure» = «Riso e lenticchie con verdure». */
export const firmaNome = (p: Pasto): string => [...new Set(p.nome.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\([^)]*\)/g, " ").split(/[^a-z0-9]+/).filter((w) => w && !PAROLE_VUOTE.has(w)))].sort().join(" ");
const firmaIngredienti = (p: Pasto): string => [...new Set(p.ingredienti.map(chiaveAlimento).filter((x): x is string => !!x))].sort().join("|");
/** Due pasti sono lo stesso pasto se hanno lo stesso nome (a meno di parole di legame) o gli stessi ingredienti (almeno due, condimenti esclusi). Pasti scritti dall'utente esclusi. */
export function pastiUguali(a: Pasto, b: Pasto): boolean {
  if (a.manuale || b.manuale) return false;
  const na = firmaNome(a);
  if (na && na === firmaNome(b)) return true;
  const ia = firmaIngredienti(a);
  return ia.includes("|") && ia === firmaIngredienti(b);
}
/** Pasti che compaiono più volte nella settimana: per ognuno, dove (giorno e pasto). */
export function pastiRipetuti(piano: Piano): { nome: string; dove: string[] }[] {
  const tutti = piano.giorni.flatMap((g) => g.pasti.map((p) => ({ p, dove: `${g.nome} ${p.tipo}` }))).filter((x) => !x.p.manuale);
  const gruppo = tutti.map((_, i) => i);
  const radice = (i: number): number => (gruppo[i] === i ? i : (gruppo[i] = radice(gruppo[i])));
  for (let i = 0; i < tutti.length; i++) for (let j = i + 1; j < tutti.length; j++) if (pastiUguali(tutti[i].p, tutti[j].p)) gruppo[radice(j)] = radice(i);
  const cluster = new Map<number, number[]>();
  tutti.forEach((_, i) => cluster.set(radice(i), [...(cluster.get(radice(i)) ?? []), i]));
  return [...cluster.values()].filter((v) => v.length > 1).map((v) => ({ nome: tutti[v[0]].p.nome, dove: v.map((i) => tutti[i].dove) }));
}

const VIETATI: Record<string, string[]> = { vegetariana: ["carne", "pesce"], vegana: ["carne", "pesce", "uova", "latticini"] };

/** Controlli di qualità sull'intero piano: piatti, dieta, calorie di ogni giorno, ripetizioni. */
export function valutaQualita(piano: Piano, o: { alimentazione: string; kcalGiorno: number }): Rilievo[] {
  const r: Rilievo[] = [];
  const vietate = VIETATI[o.alimentazione] ?? [];
  for (const g of piano.giorni) {
    for (const p of g.pasti) {
      r.push(...valutaPasto(p, g.nome));
      if (!p.manuale) {
        const violate = vietate.filter((v) => categorie(p).has(v));
        if (violate.length) r.push({ gravita: "grave", testo: `${g.nome}, ${p.tipo}: «${p.nome}» contiene ${violate.join(" e ")}, non ammessi nell'alimentazione ${o.alimentazione}.` });
      }
    }
    // Con l'alimentazione vegana i legumi (tofu e simili compresi) sono l'unica fonte di proteine: due pasti al giorno non si possono evitare.
    for (const x of alimentiRipetuti(g).filter((y) => y.gruppo))
      r.push({ gravita: o.alimentazione === "vegana" && x.alimento === "legumi" ? "info" : "attenzione", testo: `${g.nome}: «${x.alimento}» compare in più pasti dello stesso giorno (${x.pasti.join(", ")}): non vanno ripetuti: scegli alimenti diversi.` });
    const kcal = g.pasti.reduce((a, p) => a + p.kcal, 0);
    if (o.kcalGiorno > 0 && Math.abs(kcal - o.kcalGiorno) / o.kcalGiorno > 0.25)
      r.push({ gravita: "attenzione", testo: `${g.nome}: ${Math.round(kcal)} kcal contro circa ${Math.round(o.kcalGiorno)} previste.` });
  }
  const altri = piano.giorni.flatMap((g) => alimentiRipetuti(g).filter((y) => !y.gruppo).map((y) => `${g.nome} ${y.alimento}`));
  if (altri.length) r.push({ gravita: "info", testo: `Alimenti ripetuti nello stesso giorno: ${altri.slice(0, 6).join("; ")}${altri.length > 6 ? "…" : ""}.` });
  for (const c of pastiRipetuti(piano)) r.push({ gravita: "attenzione", testo: `«${c.nome}» compare ${c.dove.length} volte nella settimana (${c.dove.join(", ")}): ogni pasto deve essere diverso.` });
  return r;
}
