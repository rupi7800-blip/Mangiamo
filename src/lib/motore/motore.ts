/**
 * Motore interno: compone i piani alimentari senza intelligenza artificiale, solo con regole e un archivio di alimenti.
 * Parte dai dati dell'utente (file, archivio, ingredienti in casa), rispetta dieta, salute, stagione, cose da evitare e frequenze obbligatorie,
 * poi calcola le quantità in grammi per avvicinarsi alle calorie e ai macronutrienti dell'obiettivo.
 */
import type { Piano, Richiesta } from "../schema";
import type { Macro } from "../nutrition";
import { kcalPerPasto } from "../nutrition";
import { gruppoDiNome, valutaPasto } from "../qualita";
import { FRUTTA, VERDURA, stagioniDi } from "../stagione";
import { citaVoce, normalizza } from "../da-evitare";
import { giorniAttesi, giorniDistribuiti, pastoHa, èPrincipale } from "../frequenze";
import { quotaDaFile } from "../priorita";
import { CIBI, haFlag, haRuolo, parole, trovaCibo, type Cibo } from "./cibi";

const GIORNI_SETTIMANA = ["Lunedì", "Martedì", "Mercoledì", "Giovedì", "Venerdì", "Sabato", "Domenica"] as const;
type Pasto = Piano["giorni"][0]["pasti"][0];
type Mira = "p" | "k" | "g";
type Comp = { cibo: Cibo; g: number; mira?: Mira; min?: number; max?: number };
type Scelta = { tipo: string; nome: string; comps: Comp[]; minuti: number; daFile?: string };
type Giorno = { gruppi: Set<string>; cibi: Set<string> };

export type OpzioniMotore = { seme?: number; limiteProteineG?: number };

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
function generatore(seme: number) {
  let a = seme >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const maiuscola = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const OLIO = CIBI.find((c) => c.ruoli === "O") as Cibo;

// ---------- Alimenti dell'utente ----------
const pulisciNome = (n: string) => n.replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").trim().toLowerCase().slice(0, 40);
const VERDURE_PAROLE = /(cavol|insalat|bietol|cicori|lattug|rucol|indivi|scarol|verz|zucc|rape|sedan|porr|radicch|carcio|spinac|fung|finocch|cipoll|peperon|pomodor|melanzan|asparag|broccol)/i;

/** Alimento sconosciuto all'archivio interno: lo si tratta come un alimento «tipico» del suo gruppo, se si riesce a capirlo. */
function generico(nome: string): Cibo | null {
  const gr = gruppoDiNome(nome);
  const base = { nome, breve: nome, euro: 5, alias: [] as string[], flags: "" };
  if (gr === "carne") return { ...base, cat: "carne", ruoli: "P", k: 150, p: 21, c: 0, g: 7, min: 80, max: 200, por: 130 };
  if (gr === "pesce" || gr === "pesce in scatola") return { ...base, cat: "pesce", ruoli: "P", k: 100, p: 19, c: 0, g: 2.5, min: 100, max: 250, por: 150 };
  if (gr === "legumi") return { ...base, cat: "legumi", ruoli: "P", k: 115, p: 8, c: 17, g: 0.5, min: 100, max: 300, por: 180 };
  if (gr === "formaggio") return { ...base, cat: "latticini", ruoli: "P", k: 250, p: 18, c: 1, g: 19, min: 40, max: 130, por: 80, flags: "L" };
  if (gr === "riso") return { ...base, cat: "cereali", ruoli: "C", k: 350, p: 7, c: 78, g: 0.6, min: 50, max: 120, por: 80 };
  if (gr === "pasta") return { ...base, cat: "cereali", ruoli: "C", k: 350, p: 12, c: 72, g: 1.5, min: 50, max: 130, por: 80, flags: "G" };
  if (FRUTTA.some((p) => p.cerca.test(nome))) return { ...base, cat: "frutta", ruoli: "F", k: 50, p: 0.7, c: 12, g: 0.2, min: 100, max: 250, por: 150 };
  if (VERDURA.some((p) => p.cerca.test(nome)) || VERDURE_PAROLE.test(nome)) return { ...base, cat: "verdura", ruoli: "V", k: 25, p: 1.8, c: 5, g: 0.3, min: 80, max: 250, por: 150 };
  return null;
}

/** Gli alimenti che l'utente ha scelto (archivio e ingredienti in casa), riconosciuti. */
export function cibiDellUtente(r: Pick<Richiesta, "archivioAlimenti" | "ingredienti">): { cibi: Cibo[]; sconosciuti: string[] } {
  const visti = new Map<string, Cibo>(), sconosciuti: string[] = [];
  for (const grezzo of [...(r.archivioAlimenti ?? []).map((a) => a.nome), ...r.ingredienti]) {
    const nome = pulisciNome(grezzo);
    if (!nome) continue;
    const c = trovaCibo(nome) ?? generico(nome);
    if (!c) { if (!sconosciuti.includes(nome)) sconosciuti.push(nome); continue; }
    if (!visti.has(c.nome)) visti.set(c.nome, c);
  }
  return { cibi: [...visti.values()], sconosciuti };
}

// ---------- Che cosa si può mangiare ----------
const PAROLE_VUOTE = new Set(["carne", "di", "del", "della", "dei", "delle", "pesce", "frutta", "verdura", "verdure", "il", "la", "le", "lo", "i", "gli", "un", "una"]);
function daEvitare(c: Cibo, elenco: string[]): boolean {
  const nomi = [c.nome, c.breve, c.cat, ...c.alias];
  return elenco.some((e) => {
    if (nomi.some((n) => citaVoce(n, e) || citaVoce(e, n) && normalizza(n).length > 3)) return true;
    const core = normalizza(e).split(" ").filter((w) => w && !PAROLE_VUOTE.has(w));
    const mie = parole(`${c.nome} ${c.alias.join(" ")}`);
    return core.length > 0 && core.every((w) => mie.includes(parole(w)[0]));
  });
}

function ammesso(c: Cibo, r: Richiesta): boolean {
  const veg = r.alimentazione === "vegetariana" || r.alimentazione === "vegana", vegano = r.alimentazione === "vegana";
  if (veg && (c.cat === "carne" || c.cat === "pesce")) return false;
  if (vegano && (c.cat === "uova" || c.cat === "latticini" || haFlag(c, "A"))) return false;
  const p = new Set<string>(r.patologie);
  if (p.has("celiachia") && haFlag(c, "G")) return false;
  if (p.has("intolleranza-lattosio") && haFlag(c, "L")) return false;
  if ((p.has("ipertensione") || p.has("insufficienza-renale")) && haFlag(c, "S")) return false;
  if (p.has("diabete") && haFlag(c, "Z")) return false;
  if (p.has("insufficienza-renale") && (haFlag(c, "K") || c.cat === "legumi" || ((haRuolo(c, "C") || haRuolo(c, "B")) && c.p > 7.5))) return false;
  if (haFlag(c, "R") && !p.has("insufficienza-renale")) return false;
  const poco = r.alimentazione === "low-carb" || r.alimentazione === "chetogenica";
  if (poco && haFlag(c, "H")) return false;
  if (r.alimentazione === "chetogenica" && (c.cat === "legumi" || (c.cat === "frutta" && !["fragole", "avocado"].includes(c.nome)))) return false;
  if (daEvitare(c, r.daEvitare ?? [])) return false;
  if (r.soloStagione && r.stagione) {
    for (const n of [c.nome, c.breve]) {
      const s = stagioniDi(n, r.zona);
      if (s && !s.stagioni.includes(r.stagione)) return false;
    }
  }
  return true;
}

// ---------- Stato della costruzione ----------
type Stato = {
  r: Richiesta; rng: () => number; ammessi: Cibo[]; utente: Set<string>; miei: boolean; poco: boolean; cheto: boolean;
  usi: Map<string, number>; perCat: Map<string, number>; perGruppo: Map<string, number>; giorniDi: Map<string, Set<number>>;
  giorni: Giorno[]; nomi: Set<string>; esclusi: Set<string>[]; soloPrincipali: boolean; limiteP?: number;
  quote: Record<string, number>; grasso: number;
};

const gruppoCibo = (c: Cibo) => gruppoDiNome(c.nome, c.cat);

function consecutivo(st: Stato, c: Cibo, d: number): boolean {
  const g = st.giorniDi.get(c.nome);
  if (!g) return false;
  const ha = (n: number) => g.has(n);
  return (ha(d - 1) && ha(d - 2)) || (ha(d - 1) && ha(d + 1)) || (ha(d + 1) && ha(d + 2));
}
const TOPPA_PROTEINE = 2, TOPPA_PASTA = 3, TOPPA_ALTRI = 4;
function oltreLimite(st: Stato, c: Cibo): boolean {
  const u = st.usi.get(c.nome) ?? 0, gr = gruppoCibo(c);
  if (haRuolo(c, "P") && ["carne", "pesce", "legumi", "uova"].includes(c.cat)) return u >= TOPPA_PROTEINE;
  if (gr === "pasta" || gr === "riso") return (st.perGruppo.get(gr) ?? 0) >= TOPPA_PASTA;
  if (/^(latte|yogurt|pane|olio)/.test(c.nome)) return false;
  return u >= TOPPA_ALTRI;
}
function punteggio(st: Stato, c: Cibo, d: number): number {
  const u = st.usi.get(c.nome) ?? 0;
  let s = st.rng() * 2 - u * 3.2;
  if (st.utente.has(c.nome)) s += (st.miei ? 6 : 3.5) * (u === 0 ? 1.4 : 0.4);
  else if (st.miei) s -= 1.5;
  if (st.limiteP && (c.nome === "pasta aproteica" || c.nome === "gnocchi di patate")) s += 2;
  if (st.giorniDi.get(c.nome)?.has(d - 1)) s -= 2.5;
  const q = st.quote[c.cat];
  if (q !== undefined && haRuolo(c, "P") && (st.perCat.get(c.cat) ?? 0) >= q) s -= 4;
  return s;
}
function bloccato(st: Stato, c: Cibo, d: number, passo: number): boolean {
  if (st.esclusi[d]?.has(c.nome) || st.giorni[d].cibi.has(c.nome)) return true;
  const gr = gruppoCibo(c);
  if (gr && st.giorni[d].gruppi.has(gr) && passo < 2) return true;
  if (passo === 0 && (consecutivo(st, c, d) || oltreLimite(st, c))) return true;
  if (passo === 1 && consecutivo(st, c, d)) return true;
  return false;
}
function scegli(st: Stato, d: number, candidati: Cibo[]): Cibo | null {
  for (let passo = 0; passo < 3; passo++) {
    const lista = candidati.filter((c) => !bloccato(st, c, d, passo));
    if (!lista.length) continue;
    let migliore = lista[0], punti = -Infinity;
    for (const c of lista) { const p = punteggio(st, c, d); if (p > punti) { punti = p; migliore = c; } }
    return migliore;
  }
  return null;
}
const conRuolo = (st: Stato, ruolo: string, filtro: (c: Cibo) => boolean = () => true) => st.ammessi.filter((c) => haRuolo(c, ruolo) && filtro(c));

// ---------- Costruzione dei pasti ----------
const COTTURE: Record<string, string[]> = { carne: ["alla piastra", "al forno", "in padella"], pesce: ["al forno", "al vapore", "in padella"] };
const PRIMI = ["pasta", "riso", "couscous", "farro", "orzo", "quinoa", "gnocchi", "grano saraceno", "polenta"];
const èPrimo = (c: Cibo) => PRIMI.some((p) => c.breve.startsWith(p) || c.nome.startsWith(p));
const scelto = <T,>(st: Stato, l: T[]): T => l[Math.floor(st.rng() * l.length)];

function fissa(c: Cibo, frazione = 1): Comp { return { cibo: c, g: Math.max(5, Math.round(c.por * frazione / 5) * 5) }; }
function variabile(c: Cibo, mira: Mira, min = c.min, max = c.max): Comp { return { cibo: c, g: (min + max) / 2, mira, min, max }; }

function principale(st: Stato, d: number, tipo: string, f: { p?: Cibo; c?: Cibo; v: Cibo[]; extra: Cibo[] }): Scelta | null {
  const proteine = conRuolo(st, "P", (c) => !(st.poco && c.cat === "legumi" && st.cheto));
  const prot = f.p ?? scegli(st, d, proteine);
  if (!prot) return null;
  st.giorni[d].cibi.add(prot.nome); const gp = gruppoCibo(prot); if (gp) st.giorni[d].gruppi.add(gp);
  let carbo: Cibo | null = null;
  if (!st.cheto) {
    carbo = f.c ?? scegli(st, d, conRuolo(st, "C", (c) => !(c.ruoli.includes("B") && prot.cat === "legumi")));
    if (carbo) { st.giorni[d].cibi.add(carbo.nome); const gc = gruppoCibo(carbo); if (gc) st.giorni[d].gruppi.add(gc); }
  }
  const verdure: Cibo[] = [...f.v];
  const nVerdure = st.cheto ? 1 : 2;
  const lista = conRuolo(st, "V");
  for (let i = verdure.length; i < nVerdure; i++) {
    const x = scegli(st, d, lista.filter((c) => !verdure.includes(c)));
    if (x) { verdure.push(x); st.giorni[d].cibi.add(x.nome); }
  }
  for (const x of f.v) st.giorni[d].cibi.add(x.nome);
  for (const x of f.extra) st.giorni[d].cibi.add(x.nome);
  const v1 = verdure[0], vn = v1 ? v1.breve : "verdure";
  let nome: string, minuti: number;
  const cottura = COTTURE[prot.cat] && prot.nome !== "bresaola" && prot.nome !== "tonno al naturale" ? scelto(st, COTTURE[prot.cat]) : "";
  if (prot.cat === "uova") { nome = `Frittata di ${vn}${carbo ? ` con ${carbo.breve}` : ""}`; minuti = 15; }
  else if (prot.cat === "legumi" && carbo && èPrimo(carbo)) { nome = `${maiuscola(carbo.breve)} e ${prot.breve} con ${vn}`; minuti = 25; }
  else if (prot.cat === "legumi") { nome = `${maiuscola(prot.breve)} con ${vn}${carbo ? ` e ${carbo.breve}` : ""}`; minuti = 20; }
  else if (prot.cat === "latticini") { nome = `${maiuscola(prot.breve)} con ${vn}${carbo ? ` e ${carbo.breve}` : ""}`; minuti = 10; }
  else if (carbo && èPrimo(carbo) && prot.nome !== "bresaola" && st.rng() < 0.6) { nome = `${maiuscola(carbo.breve)} con ${prot.breve} e ${vn}`; minuti = 25; }
  else { nome = `${maiuscola(prot.breve)}${cottura ? ` ${cottura}` : ""} con ${vn}${carbo ? ` e ${carbo.breve}` : ""}`; minuti = prot.cat === "pesce" ? 20 : 25; }
  if (prot.nome === "tonno al naturale" || prot.nome === "bresaola") minuti = Math.min(minuti, 10);
  for (const e of f.extra) nome += e.ruoli.includes("F") ? `, poi ${e.breve}` : ` e ${e.breve}`;
  const alto = st.cheto || (st.poco && !carbo);
  const comps: Comp[] = [variabile(prot, "p", st.limiteP ? Math.max(25, prot.min * 0.3) : prot.min, prot.max)];
  if (carbo) {
    const poco = st.poco ? 0.6 : st.grasso > 0.36 ? 0.85 : 1;
    comps.push(variabile(carbo, "k", carbo.min * (st.poco ? 0.5 : 1), carbo.max * (carbo.cat === "tuberi" ? 1 : 1.3) * poco));
  }
  if (st.poco || st.grasso > 0.36) {
    const lato = scegli(st, d, st.ammessi.filter((c) => c.nome === "avocado" || c.ruoli === "N"));
    if (lato) { st.giorni[d].cibi.add(lato.nome); comps.push(variabile(lato, "k", lato.min, lato.max * 3)); }
  }
  for (const v of verdure) comps.push(fissa(v, 0.75));
  for (const e of f.extra) comps.push(fissa(e, 0.8));
  comps.push(variabile(OLIO, "g", alto ? 10 : 5, alto ? 45 : 30));
  return { tipo, nome, comps, minuti: Math.min(minuti, Math.max(5, st.r.minutiPerPasto)) };
}

const FRUTTA_POCO = new Set(["fragole", "avocado", "kiwi", "pompelmo"]);
function colazione(st: Stato, d: number, tipo: string, f: { extra: Cibo[] }): Scelta | null {
  const frutta = conRuolo(st, "F", (c) => !(st.poco && !FRUTTA_POCO.has(c.nome) && haFlag(c, "H")) && c.nome !== "avocado");
  let comps: Comp[], nome: string;
  if (st.poco) {
    const base = scegli(st, d, st.ammessi.filter((c) => c.nome === "yogurt greco 0%" || c.nome === "ricotta" || c.nome === "uova" || c.nome === "fiocchi di latte"));
    const noci = scegli(st, d, conRuolo(st, "N", (c) => c.cat === "frutta secca"));
    const fr = st.cheto ? null : scegli(st, d, frutta.filter((c) => FRUTTA_POCO.has(c.nome)));
    if (!base || !noci) return null;
    for (const c of [base, noci, fr]) if (c) st.giorni[d].cibi.add(c.nome);
    const gb = gruppoCibo(base); if (gb) st.giorni[d].gruppi.add(gb);
    nome = base.nome === "uova" ? `Uova strapazzate con ${noci.breve}` : `${maiuscola(base.breve)} con ${noci.breve}${fr ? ` e ${fr.breve}` : ""}`;
    comps = [variabile(base, "p", base.min, base.max), variabile(noci, "g", 10, 40), ...(fr ? [fissa(fr, 0.8)] : [])];
  } else if (st.rng() < 0.3) {
    const pane = scegli(st, d, st.ammessi.filter((c) => c.nome.startsWith("pane") || c.nome === "fette biscottate"));
    const dolce = scegli(st, d, conRuolo(st, "D", (c) => c.nome !== "yogurt greco 0%" && c.nome !== "cioccolato fondente"));
    const bere = scegli(st, d, conRuolo(st, "L"));
    if (!pane || !dolce || !bere) return null;
    for (const c of [pane, dolce, bere]) st.giorni[d].cibi.add(c.nome);
    const gd = gruppoCibo(dolce); if (gd) st.giorni[d].gruppi.add(gd);
    nome = `${maiuscola(pane.breve)} con ${dolce.breve} e ${bere.breve}`;
    comps = [variabile(pane, "k", pane.min, pane.max * 1.3), fissa(dolce, 0.8), fissa(bere)];
  } else {
    const bere = scegli(st, d, conRuolo(st, "L"));
    const cer = scegli(st, d, conRuolo(st, "B", (c) => !c.ruoli.includes("C") || c.nome === "gallette di riso" ? !c.nome.startsWith("pane") : true).filter((c) => !c.nome.startsWith("pane")));
    const fr = scegli(st, d, frutta);
    if (!bere || !cer) return null;
    for (const c of [bere, cer, fr]) if (c) st.giorni[d].cibi.add(c.nome);
    nome = `${maiuscola(bere.breve)} con ${cer.breve}${fr ? ` e ${fr.breve}` : ""}`;
    comps = [variabile(cer, "k", cer.min, cer.max * 1.5), fissa(bere), ...(fr ? [variabile(fr, "k", fr.min, Math.min(fr.max, 250))] : [])];
  }
  for (const e of f.extra) { st.giorni[d].cibi.add(e.nome); comps.push(fissa(e, 0.8)); nome += e.ruoli.includes("F") ? `, poi ${e.breve}` : ` e ${e.breve}`; }
  return { tipo, nome, comps, minuti: Math.min(5, Math.max(2, st.r.minutiPerPasto)) };
}

function spuntino(st: Stato, d: number, tipo: string, f: { extra: Cibo[] }): Scelta | null {
  const frutta = conRuolo(st, "F", (c) => !(st.poco && !FRUTTA_POCO.has(c.nome) && haFlag(c, "H")));
  const fr = scegli(st, d, frutta.filter((c) => c.nome !== "avocado"));
  const accanto = scegli(st, d, st.rng() < 0.55 ? conRuolo(st, "N", (c) => c.cat === "frutta secca") : conRuolo(st, "L", (c) => c.ruoli.includes("L") && c.nome.startsWith("yogurt")));
  if (!fr && !accanto) return null;
  const comps: Comp[] = [];
  let nome = "";
  if (fr) { st.giorni[d].cibi.add(fr.nome); comps.push(variabile(fr, "k", fr.min, Math.min(fr.max * 1.2, 300))); nome = maiuscola(fr.breve); }
  if (accanto) {
    st.giorni[d].cibi.add(accanto.nome);
    comps.push(accanto.cat === "frutta secca" ? variabile(accanto, "g", 10, 40) : fissa(accanto));
    nome = fr ? `${nome} con ${accanto.breve}` : maiuscola(accanto.breve);
  }
  for (const e of f.extra) { st.giorni[d].cibi.add(e.nome); comps.push(fissa(e, 0.8)); nome += e.ruoli.includes("F") ? `, poi ${e.breve}` : ` e ${e.breve}`; }
  return { tipo, nome, comps, minuti: Math.min(2, Math.max(2, st.r.minutiPerPasto)) };
}

// ---------- Quantità ----------
function risolvi(s: Scelta, T: { k: number; p: number; g: number }): Pasto {
  const comps = s.comps.map((c) => ({ ...c }));
  const totale = (escludi?: Comp) => comps.reduce((a, c) => (c === escludi ? a : { k: a.k + (c.cibo.k * c.g) / 100, p: a.p + (c.cibo.p * c.g) / 100, g: a.g + (c.cibo.g * c.g) / 100, c: a.c + (c.cibo.c * c.g) / 100 }), { k: 0, p: 0, g: 0, c: 0 });
  // Se non c'è una voce per le calorie, la regola la prima voce variabile.
  if (!comps.some((c) => c.mira === "k")) { const x = comps.find((c) => c.mira); if (x) x.mira = "k"; }
  for (let it = 0; it < 40; it++)
    for (const mira of ["p", "g", "k"] as const) {
      const gruppo = comps.filter((c) => c.mira === mira);
      if (!gruppo.length) continue;
      const altri = comps.filter((c) => c.mira !== mira).reduce((a, c) => a + (mira === "p" ? c.cibo.p : mira === "g" ? c.cibo.g : c.cibo.k) * c.g / 100, 0);
      const resto = Math.max(0, T[mira] - altri);
      // tutte le voci del gruppo salgono insieme, della stessa frazione del loro intervallo
      const den = (c: Cibo) => (mira === "p" ? c.p : mira === "g" ? c.g : c.k) / 100;
      const minimo = gruppo.reduce((a, c) => a + den(c.cibo) * (c.min ?? 5), 0), ampiezza = gruppo.reduce((a, c) => a + den(c.cibo) * ((c.max ?? 500) - (c.min ?? 5)), 0);
      const t = ampiezza > 0 ? clamp((resto - minimo) / ampiezza, 0, 1) : 0;
      for (const c of gruppo) c.g = (c.min ?? 5) + t * ((c.max ?? 500) - (c.min ?? 5));
    }
  for (const c of comps) c.g = Math.max(5, Math.round(c.g / 5) * 5);
  const t = totale();
  const r1 = (x: number) => Math.round(x * 10) / 10;
  return {
    tipo: s.tipo, nome: s.nome,
    ingredienti: comps.map((c) => ({ nome: c.cibo.nome, grammi: c.g, categoria: c.cibo.cat })),
    kcal: Math.round(t.k), proteine: r1(t.p), carboidrati: r1(t.c), grassi: r1(t.g),
    minuti: s.minuti, costoEuro: Math.round(comps.reduce((a, c) => a + (c.g / 1000) * c.cibo.euro, 0) * 100) / 100,
    procedimento: "",
  };
}
const obiettivoPasto = (ob: Macro, kcal: number, limiteP?: number) => {
  const f = kcal / ob.kcal;
  const p = limiteP ? Math.min(ob.proteineG, limiteP * 0.62) : ob.proteineG;
  return { k: kcal, p: p * f, g: ob.grassiG * f };
};

// ---------- File dell'utente ----------
type PiattoFile = { pasto: string; nome: string; ingredienti: string[]; chiave: string };
function piattiDaiFile(r: Richiesta): PiattoFile[] {
  const visti = new Set<string>(), out: PiattoFile[] = [];
  for (const p of r.pianiEsempio ?? []) for (const x of p.piatti ?? []) {
    const chiave = normalizza(x.nome);
    if (!chiave || visti.has(chiave)) continue;
    visti.add(chiave); out.push({ pasto: x.pasto, nome: x.nome, ingredienti: x.ingredienti, chiave });
  }
  return out;
}
function scelteDaPiatto(st: Stato, d: number, tipo: string, piatto: PiattoFile): Scelta | null {
  const comps: Comp[] = [];
  const vistiNomi = new Set<string>();
  for (const i of piatto.ingredienti) {
    const nome = pulisciNome(i);
    const c = trovaCibo(nome) ?? generico(nome);
    if (!c || vistiNomi.has(c.nome) || !ammesso(c, st.r) || c.nome === OLIO.nome) continue;
    vistiNomi.add(c.nome);
    if (st.giorni[d].cibi.has(c.nome) || st.esclusi[d]?.has(c.nome)) return null;
    const gr = gruppoCibo(c);
    if (gr && st.giorni[d].gruppi.has(gr)) return null;
    comps.push(haRuolo(c, "P") ? variabile(c, "p") : haRuolo(c, "C") || haRuolo(c, "B") ? variabile(c, "k", c.min, c.max * 1.4) : fissa(c, haRuolo(c, "V") ? 0.75 : 1));
  }
  if (!comps.length) return null;
  if (èPrincipale(tipo) && !comps.some((c) => c.mira === "p")) return null;
  if (èPrincipale(tipo)) comps.push(variabile(OLIO, "g", 5, 30));
  return { tipo, nome: piatto.nome, comps, minuti: Math.min(èPrincipale(tipo) ? 25 : 5, Math.max(5, st.r.minutiPerPasto)), daFile: piatto.chiave };
}

// ---------- Frequenze obbligatorie ----------
type Forzati = { p?: Cibo; c?: Cibo; v: Cibo[]; extra: Cibo[] };
const nuoviForzati = (): Forzati => ({ v: [], extra: [] });
const comeIngrediente = (c: Cibo): { tipo: string; nome: string; ingredienti: { nome: string; grammi: number; categoria: string }[] } =>
  ({ tipo: "x", nome: "", ingredienti: [{ nome: c.nome, grammi: 1, categoria: c.cat }] });
const corrisponde = (c: Cibo, alimento: string) => pastoHa(comeIngrediente(c) as never, alimento.trim().toLowerCase());

function pianificaFrequenze(st: Stato): { forzati: Forzati[][]; ok: boolean } {
  const r = st.r, nGiorni = r.giorni;
  const nPrinc = r.pastiPerGiorno.filter(èPrincipale).length;
  // forzati[giorno][indice del pasto principale]
  const forzati: Forzati[][] = Array.from({ length: nGiorni }, () => Array.from({ length: Math.max(1, nPrinc) }, nuoviForzati));
  const richiesti = r.frequenze.reduce((t, f) => t + giorniAttesi(f.volteSettimana, nGiorni), 0);
  st.soloPrincipali = nPrinc > 0 && richiesti <= nGiorni * nPrinc;
  let ok = true;
  r.frequenze.forEach((f, fi) => {
    const alimento = f.alimento.trim().toLowerCase();
    if (!alimento) return;
    const n = giorniAttesi(f.volteSettimana, nGiorni), giorni = new Set(giorniDistribuiti(n, nGiorni).map((g) => (g + fi) % nGiorni));
    const adatti = st.ammessi.filter((c) => corrisponde(c, alimento));
    for (let d = 0; d < nGiorni; d++) {
      if (!giorni.has(d)) {
        if (r.frequenzeTassative) for (const c of CIBI) if (corrisponde(c, alimento)) st.esclusi[d].add(c.nome);
        continue;
      }
      if (!adatti.length) { ok = false; continue; }
      // il cibo più «dell'utente» e meno usato; poi si assegna a un pasto principale libero per quel ruolo
      const ordinati = [...adatti].sort((a, b) => (Number(st.utente.has(b.nome)) - Number(st.utente.has(a.nome))) + (st.usi.get(a.nome) ?? 0) * 0.01 - (st.usi.get(b.nome) ?? 0) * 0.01 + (st.rng() - 0.5));
      const x = ordinati[0];
      const slot = forzati[d];
      const posti = slot.map((_, i) => (i + d + fi) % slot.length);
      const ruolo = haRuolo(x, "P") ? "p" : haRuolo(x, "C") ? "c" : haRuolo(x, "V") ? "v" : "extra";
      let messo = false;
      for (const i of posti) {
        const s = slot[i];
        if (ruolo === "p" && !s.p) { s.p = x; messo = true; }
        else if (ruolo === "c" && !s.c) { s.c = x; messo = true; }
        else if (ruolo === "v" && s.v.length < 2) { s.v.push(x); messo = true; }
        if (messo) break;
      }
      if (!messo) slot[posti[0]].extra.push(x);
      st.usi.set(x.nome, st.usi.get(x.nome) ?? 0); // solo per ordinare
    }
  });
  return { forzati, ok };
}

// ---------- Piano ----------
function creaStato(r: Richiesta, opz: OpzioniMotore, ob: Macro): Stato {
  const { cibi } = cibiDellUtente(r);
  const senzaLatte = r.alimentazione === "vegana" || r.patologie.includes("intolleranza-lattosio");
  const base = CIBI.filter((c) => ammesso(c, r) && (senzaLatte || !(c.cat === "altro" && c.ruoli === "L")) && !(c.nome.includes("soia") && !senzaLatte));
  const utente = new Set<string>();
  const ammessi = [...base];
  for (const c of cibi) {
    if (!ammesso(c, r)) continue;
    utente.add(c.nome);
    if (!ammessi.some((x) => x.nome === c.nome)) ammessi.push(c);
  }
  const n = r.giorni * r.pastiPerGiorno.filter(èPrincipale).length;
  const colesterolo = r.patologie.includes("colesterolo-alto");
  return {
    r, rng: generatore(opz.seme ?? Math.floor(Math.random() * 2 ** 31)), ammessi, utente, miei: r.priorita === "miei",
    poco: r.alimentazione === "low-carb" || r.alimentazione === "chetogenica", cheto: r.alimentazione === "chetogenica",
    usi: new Map(), perCat: new Map(), perGruppo: new Map(), giorniDi: new Map(),
    giorni: Array.from({ length: r.giorni }, () => ({ gruppi: new Set<string>(), cibi: new Set<string>() })),
    nomi: new Set(), esclusi: Array.from({ length: r.giorni }, () => new Set<string>()), soloPrincipali: false, limiteP: opz.limiteProteineG,
    grasso: (ob.grassiG * 9) / ob.kcal,
    quote: { carne: Math.ceil(n * (colesterolo ? 0.2 : 0.3)), pesce: Math.ceil(n * 0.3), legumi: Math.ceil(n * 0.3), uova: colesterolo ? 1 : Math.ceil(n * 0.12) + 1, latticini: colesterolo ? 1 : Math.ceil(n * 0.12) + 1 },
  };
}

function registra(st: Stato, d: number, s: Scelta) {
  for (const c of s.comps) {
    const n = c.cibo.nome;
    if (c.cibo === OLIO) continue;
    st.usi.set(n, (st.usi.get(n) ?? 0) + 1);
    if (!st.giorniDi.has(n)) st.giorniDi.set(n, new Set());
    st.giorniDi.get(n)?.add(d);
    st.giorni[d].cibi.add(n);
    const gr = gruppoCibo(c.cibo);
    if (gr) { st.giorni[d].gruppi.add(gr); st.perGruppo.set(gr, (st.perGruppo.get(gr) ?? 0) + 1); }
    if (haRuolo(c.cibo, "P")) st.perCat.set(c.cibo.cat, (st.perCat.get(c.cibo.cat) ?? 0) + 1);
  }
  st.nomi.add(s.nome.toLowerCase());
}
/** Costruisce un pasto per il tipo dato, riprovando finché il piatto è sensato e non è già nel piano. */
function costruisci(st: Stato, d: number, tipo: string, f: Forzati, piatti: PiattoFile[], daFile: { usati: Set<string>; voglio: boolean }): Scelta | null {
  const salva = { cibi: new Set(st.giorni[d].cibi), gruppi: new Set(st.giorni[d].gruppi) };
  const ripristina = () => { st.giorni[d].cibi = new Set(salva.cibi); st.giorni[d].gruppi = new Set(salva.gruppi); };
  // 1) un piatto dei file dell'utente, se ne serve ancora uno
  if (daFile.voglio && !f.p && !f.c && !f.v.length && !f.extra.length) {
    const candidati = piatti.filter((p) => !daFile.usati.has(p.chiave) && (p.pasto === tipo || (!p.pasto && èPrincipale(tipo)) || (!p.pasto && false)));
    for (let i = candidati.length - 1; i > 0; i--) { const j = Math.floor(st.rng() * (i + 1)); [candidati[i], candidati[j]] = [candidati[j], candidati[i]]; }
    for (const p of candidati) {
      const s = scelteDaPiatto(st, d, tipo, p);
      if (!s || st.nomi.has(s.nome.toLowerCase())) continue;
      const prova = risolvi(s, { k: 100, p: 0, g: 0 });
      if (valutaPasto(prova, "").some((a) => a.gravita !== "info")) continue;
      daFile.usati.add(p.chiave);
      return s;
    }
  }
  // 2) un piatto nuovo
  for (let prova = 0; prova < 14; prova++) {
    ripristina();
    const s = èPrincipale(tipo) ? principale(st, d, tipo, f) : tipo === "colazione" ? colazione(st, d, tipo, f) : spuntino(st, d, tipo, f);
    if (!s) continue;
    if (st.nomi.has(s.nome.toLowerCase()) && prova < 13) continue;
    return s;
  }
  ripristina();
  return null;
}

export type RisultatoMotore = { piano: Piano; note: string[]; ok: boolean };

export function generaPianoInterno(r: Richiesta, obiettivo: Macro, opz: OpzioniMotore = {}): RisultatoMotore {
  const st = creaStato(r, opz, obiettivo);
  const note: string[] = [];
  const { sconosciuti } = cibiDellUtente(r);
  if (sconosciuti.length) note.push(`Non so come usare questi alimenti, li ho lasciati fuori: ${sconosciuti.slice(0, 8).join(", ")}.`);
  const kcalTipo = kcalPerPasto(obiettivo.kcal, r.pastiPerGiorno, r.ripartoPasti);
  const { forzati, ok } = pianificaFrequenze(st);
  const piatti = piattiDaiFile(r);
  const daFile = { usati: new Set<string>(), voglio: false };
  const totaleSlot = r.giorni * r.pastiPerGiorno.length;
  const voglioFile = piatti.length ? Math.min(Math.ceil(totaleSlot * quotaDaFile(r.priorita === "ia" ? "miei" : r.priorita)), piatti.length) : 0;
  const tipi = TIPI_ORDINE.filter((t) => (r.pastiPerGiorno as readonly string[]).includes(t));
  const principali = tipi.filter(èPrincipale);
  const giorni: Piano["giorni"] = [];
  let fatti = 0;
  for (let d = 0; d < r.giorni; d++) {
    const scelte = new Map<string, Scelta>();
    const ordine = [...principali, ...tipi.filter((t) => !èPrincipale(t))];
    for (const tipo of ordine) {
      const idx = principali.indexOf(tipo);
      const f = idx >= 0 ? forzati[d][idx] ?? nuoviForzati() : nuoviForzati();
      daFile.voglio = voglioFile > 0 && daFile.usati.size < voglioFile && daFile.usati.size <= fatti * (voglioFile / totaleSlot) + 1;
      const s = costruisci(st, d, tipo, f, piatti, daFile);
      fatti++;
      if (!s) continue;
      scelte.set(tipo, s);
      registra(st, d, s);
    }
    const Tk: Record<string, number> = { ...kcalTipo };
    const rifai = () => tipi.flatMap((t) => { const x = scelte.get(t); return x ? [risolvi(x, obiettivoPasto(obiettivo, Tk[t], opz.limiteProteineG))] : []; });
    let pasti = rifai();
    // Correzione del giorno: le calorie totali devono avvicinarsi all'obiettivo.
    for (let giro = 0; giro < 3; giro++) {
      const tot = pasti.reduce((a, p) => a + p.kcal, 0);
      if (!tot || Math.abs(tot - obiettivo.kcal) / obiettivo.kcal < 0.03) break;
      for (const t of Object.keys(Tk)) Tk[t] *= obiettivo.kcal / tot;
      pasti = rifai();
    }
    giorni.push({ nome: GIORNI_SETTIMANA[d], pasti });
  }
  if (!ok) note.push("Per qualche alimento obbligatorio non ho trovato un'alternativa adatta alla tua alimentazione.");
  return { piano: { giorni }, note, ok };
}

const TIPI_ORDINE = ["colazione", "spuntino", "pranzo", "merenda", "cena"];

/**
 * Sostituisce un pasto del piano con un altro, scelto con le stesse regole: non ripete gli alimenti già presenti nel giorno
 * né i piatti già nel piano e mantiene le frequenze obbligatorie. null se non trova niente di valido.
 */
export function sostituisciPastoInterno(r: Richiesta, obiettivo: Macro, piano: Piano, giorno: number, indice: number, opz: OpzioniMotore = {}): Piano | null {
  const vecchio = piano.giorni[giorno]?.pasti[indice];
  if (!vecchio) return null;
  const st = creaStato(r, opz, obiettivo);
  const kcalTipo = kcalPerPasto(obiettivo.kcal, r.pastiPerGiorno, r.ripartoPasti);
  // Stato dagli altri pasti del piano.
  piano.giorni.forEach((g, d) => g.pasti.forEach((p, i) => {
    if (d === giorno && i === indice) return;
    const comps: Comp[] = p.ingredienti.flatMap((x) => { const c = trovaCibo(x.nome) ?? generico(x.nome); return c ? [{ cibo: c, g: x.grammi }] : []; });
    if (d >= st.giorni.length) return;
    registra(st, d, { tipo: p.tipo, nome: p.nome, comps, minuti: p.minuti });
  }));
  const f = nuoviForzati();
  // Frequenze obbligatorie: ciò che il vecchio pasto aveva di obbligatorio deve restare, il resto non deve comparire.
  if (r.frequenzeTassative) for (const fr of r.frequenze) {
    const a = fr.alimento.trim().toLowerCase();
    if (!a) continue;
    if (pastoHa(vecchio, a)) {
      const x = st.ammessi.find((c) => corrisponde(c, a) && vecchio.ingredienti.some((i) => i.nome === c.nome)) ?? st.ammessi.find((c) => corrisponde(c, a));
      if (x) { if (haRuolo(x, "P") && !f.p) f.p = x; else if (haRuolo(x, "C") && !f.c) f.c = x; else if (haRuolo(x, "V") && f.v.length < 2) f.v.push(x); else f.extra.push(x); }
    } else for (const c of CIBI) if (corrisponde(c, a)) st.esclusi[giorno].add(c.nome);
  }
  const vuoto = { usati: new Set<string>(), voglio: false };
  for (let prova = 0; prova < 40; prova++) {
    const s = costruisci(st, giorno, vecchio.tipo, { p: f.p, c: f.c, v: [...f.v], extra: [...f.extra] }, [], vuoto);
    if (!s) continue;
    const nuovo = risolvi(s, obiettivoPasto(obiettivo, kcalTipo[vecchio.tipo] ?? vecchio.kcal, opz.limiteProteineG));
    if (nuovo.nome.toLowerCase() === vecchio.nome.toLowerCase()) continue;
    if (valutaPasto(nuovo, piano.giorni[giorno].nome).some((a) => a.gravita !== "info")) continue;
    return { giorni: piano.giorni.map((g, d) => (d !== giorno ? g : { ...g, pasti: g.pasti.map((p, i) => (i === indice ? nuovo : p)) })) };
  }
  return null;
}
