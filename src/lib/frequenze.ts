import type { Piano } from "./schema";
import { alimentiInComune, gruppoDiNome, PAROLE_FORMAGGI, usoIngredientiPrincipali } from "./qualita";

/**
 * Frequenze obbligatorie: un alimento deve comparire in esattamente N giorni del piano.
 * Si rispettano senza mai alterare un piatto: o resta com'è, o è sostituito da un altro piatto vero
 * (scambio tra giorni, ripetizione di un piatto già presente, piatto di un archivio); ciò che non si risolve
 * così lo rifà l'IA, un giorno alla volta, e se nemmeno così si riesce il piano non viene consegnato.
 */
export type Frequenza = { alimento: string; volteSettimana: number };
type Pasto = Piano["giorni"][0]["pasti"][0];
type Giorno = Piano["giorni"][0];

/** In quanti giorni del piano deve comparire un alimento richiesto N volte a settimana (mai più dei giorni del piano). */
export const giorniAttesi = (volteSettimana: number, giorni: number): number =>
  Math.max(0, Math.min(giorni, Math.round((volteSettimana * giorni) / 7)));

/** Sceglie k giorni ben distanziati su n (per esempio 3 su 7: martedì, giovedì, sabato). */
export const giorniDistribuiti = (k: number, n: number): number[] =>
  k <= 0 || n <= 0 ? [] : Array.from({ length: Math.min(k, n) }, (_, i) => Math.floor(((i + 0.5) * n) / Math.min(k, n)));

const testoIngrediente = (i: { nome: string; categoria?: string }) => `${i.nome} ${i.categoria ?? ""}`.toLowerCase();
const FORMAGGI = PAROLE_FORMAGGI;
/** Tutti i legumi che si trovano facilmente (anche senza la categoria), come espressioni: "fagiolini" sono verdura e non contano. */
export const LEGUMI = ["legum", "ceci(?![a-z])", "cicerchi", "lenticchi", "fagioli(?![a-z])", "fagiolo(?![a-z])", "borlotti", "cannellini", "piselli", "fave(?![a-z])", "lupini", "edamame", "azuki", "roveja"];
/** Parole da cercare per un alimento richiesto: i nomi generici (formaggi, uovo…) comprendono i prodotti veri. */
const termini = (chiave: string): string[] => {
  if (chiave === "formaggi" || chiave === "formaggio") return FORMAGGI;
  if (chiave === "uovo") return ["uova", "uovo"];
  if (chiave === "legumi" || chiave === "legume") return LEGUMI; // qualsiasi legume che si trova in commercio
  if (chiave === "pesci") return ["pesce"];
  return [chiave];
};
export const pastoHa = (p: Pasto, chiave: string): boolean => { const t = termini(chiave); return p.ingredienti.some((i) => { const x = testoIngrediente(i); return t.some((w) => (t === LEGUMI ? new RegExp(w).test(x) : x.includes(w))); }); };
export const giornoHa = (g: Giorno, chiave: string): boolean => g.pasti.some((p) => pastoHa(p, chiave));
const giorniCon = (piano: Piano, chiave: string): number[] => piano.giorni.flatMap((g, i) => (giornoHa(g, chiave) ? [i] : []));
const chiaveDi = (a: string) => a.trim().toLowerCase();

/** Pranzo e cena sono i pasti principali: gli alimenti obbligatori vanno prima lì, poi a colazione, per ultimi in spuntino e merenda. */
export const èPrincipale = (tipo: string): boolean => tipo === "pranzo" || tipo === "cena";
const livelloPasto = (tipo: string): number => (èPrincipale(tipo) ? 0 : tipo === "colazione" ? 1 : tipo === "spuntino" ? 2 : 3);

/** Quante presenze obbligatorie (alimento, giorno) servono e quanti pasti principali ci sono: se bastano, colazione e spuntini restano liberi. */
function bilancioPosti(piano: Piano, frequenze: Frequenza[], giorni: number) {
  const n = piano.giorni.length;
  const richiesti = frequenze.filter((f) => chiaveDi(f.alimento)).reduce((t, f) => t + Math.min(giorniAttesi(f.volteSettimana, giorni), n), 0);
  const principali = piano.giorni.reduce((t, g) => t + g.pasti.filter((m) => èPrincipale(m.tipo)).length, 0);
  return { richiesti, principali, soloPrincipali: richiesti <= principali };
}

/** Tutte le frequenze sono esattamente quelle richieste, e (se i pasti principali bastano) nessun alimento obbligatorio sta fuori da pranzo e cena? */
export function frequenzeRispettate(piano: Piano, frequenze: Frequenza[], giorni: number): boolean {
  const conteggi = frequenze.every((f) => {
    const k = giorniAttesi(f.volteSettimana, giorni), c = chiaveDi(f.alimento);
    return !c || giorniCon(piano, c).length === Math.min(k, piano.giorni.length);
  });
  if (!conteggi || !bilancioPosti(piano, frequenze, giorni).soloPrincipali) return conteggi;
  const chiavi = frequenze.map((f) => chiaveDi(f.alimento)).filter(Boolean);
  return piano.giorni.every((g) => g.pasti.every((m) => èPrincipale(m.tipo) || !chiavi.some((c) => pastoHa(m, c))));
}

/** Quali giorni tenere (o aggiungere) perché l'alimento compaia in k giorni, spostando il meno possibile. */
function giorniTarget(S: number[], k: number, n: number): number[] {
  if (S.length === k) return S;
  if (S.length > k) return k === 0 ? [] : Array.from({ length: k }, (_, i) => S[Math.floor(((i + 0.5) * S.length) / k)]);
  if (S.length === 0) return giorniDistribuiti(k, n);
  const T = [...S];
  while (T.length < k) { // si aggiunge il giorno più lontano da quelli già presenti
    let migliore = -1, distanza = -1;
    for (let d = 0; d < n; d++) {
      if (T.includes(d)) continue;
      const dist = Math.min(...T.map((t) => Math.abs(t - d)));
      if (dist > distanza) { distanza = dist; migliore = d; }
    }
    T.push(migliore);
  }
  return T.sort((a, b) => a - b);
}

/** soloPrincipali: gli alimenti obbligatori vanno in pranzo e cena (i pasti principali bastano), mai in colazione, spuntino o merenda. */
export type VincoliGiorno = { includi: string[]; escludi: string[]; soloPrincipali?: boolean };

type Regola = { alimento: string; chiave: string; k: number; target: Set<number> };

/**
 * Giorni in cui ogni alimento deve esserci, scelti una volta sola dal piano di partenza.
 * Gli alimenti che hanno già abbastanza giorni si fissano per primi; gli altri finiscono nei giorni meno carichi,
 * così due alimenti diversi non vengono pretesi nello stesso giorno se si può evitare (un giorno ha pochi pasti principali).
 */
function regole(piano: Piano, frequenze: Frequenza[], giorni: number): Regola[] {
  const n = piano.giorni.length;
  const soloPrincipali = bilancioPosti(piano, frequenze, giorni).soloPrincipali;
  const capienza = piano.giorni.map((g) => Math.max(1, g.pasti.filter((m) => !soloPrincipali || èPrincipale(m.tipo)).length));
  const elenco = frequenze.map((f, indice) => ({ indice, alimento: f.alimento.trim(), chiave: chiaveDi(f.alimento), volte: f.volteSettimana })).filter((f) => f.chiave)
    .map((f) => ({ ...f, k: Math.min(giorniAttesi(f.volte, giorni), n), S: giorniCon(piano, f.chiave) }));
  const carico = new Array<number>(n).fill(0);
  const scelti = new Map<number, number[]>();
  // alimenti dello stesso gruppo (pollo e manzo: carne; ceci e lenticchie: legumi) non vanno nello stesso giorno, se si può evitare
  const gruppoDi = (f: (typeof elenco)[number]) => gruppoDiNome(f.chiave);
  const gruppiNelGiorno: string[][] = Array.from({ length: n }, () => []);
  const conflitto = (f: (typeof elenco)[number], d: number) => { const g = gruppoDi(f); return g !== null && gruppiNelGiorno[d].includes(g); };
  const fissa = (f: (typeof elenco)[number], T: number[]) => { scelti.set(f.indice, T); T.forEach((d) => { carico[d]++; const g = gruppoDi(f); if (g) gruppiNelGiorno[d].push(g); }); };
  // sceglie k giorni tra quelli ammessi: i meno carichi, tenendo se possibile i giorni già buoni e ben distanziati
  const greedy = (f: (typeof elenco)[number], partenza: number[], ammessi: number[], base: number[]) => {
    const T = [...partenza];
    while (T.length < f.k) {
      let migliore = -1, punteggio = -Infinity;
      for (const d of ammessi) {
        if (T.includes(d)) continue;
        const dist = T.length ? Math.min(...T.map((t) => Math.abs(t - d))) : 0;
        const p = -2000 * Number(conflitto(f, d)) - 1000 * carico[d] + dist + (base.includes(d) ? 0.5 : 0) + (f.S.includes(d) ? 0.25 : 0);
        if (p > punteggio) { punteggio = p; migliore = d; }
      }
      T.push(migliore);
    }
    return T.sort((x, y) => x - y);
  };
  const tutti = Array.from({ length: n }, (_, d) => d);
  for (const f of elenco.filter((x) => x.S.length >= x.k)) {
    const base = giorniTarget(f.S, f.k, n);
    fissa(f, base.some((d) => carico[d] >= capienza[d] || conflitto(f, d)) ? greedy(f, [], f.S, base) : base);
  }
  for (const f of elenco.filter((x) => x.S.length < x.k)) {
    const base = giorniTarget(f.S, f.k, n);
    fissa(f, base.every((d) => (carico[d] === 0 || f.S.includes(d)) && !conflitto(f, d)) ? base : greedy(f, f.S, tutti, base));
  }
  return elenco.sort((x, y) => x.indice - y.indice).map((f) => ({ alimento: f.alimento, chiave: f.chiave, k: f.k, target: new Set(scelti.get(f.indice) ?? []) }));
}

/** Per ogni giorno: cosa deve contenere e cosa non deve contenere, per rispettare tutti gli obblighi. */
export function vincoliPerGiorno(piano: Piano, frequenze: Frequenza[], giorni: number): VincoliGiorno[] {
  const R = regole(piano, frequenze, giorni);
  const soloPrincipali = bilancioPosti(piano, frequenze, giorni).soloPrincipali;
  return piano.giorni.map((_, d) => ({
    includi: R.filter((r) => r.target.has(d)).map((r) => r.alimento),
    escludi: R.filter((r) => !r.target.has(d)).map((r) => r.alimento),
    soloPrincipali,
  }));
}

/** Un giorno rispetta i vincoli? (tutto ciò che deve esserci c'è, nulla di ciò che non deve esserci; con soloPrincipali, solo in pranzo e cena) */
export const giornoRispetta = (g: Giorno, v: VincoliGiorno): boolean => {
  if (!v.escludi.every((a) => !giornoHa(g, chiaveDi(a)))) return false;
  if (!v.soloPrincipali) return v.includi.every((a) => giornoHa(g, chiaveDi(a)));
  const principali = g.pasti.filter((m) => èPrincipale(m.tipo)), altri = g.pasti.filter((m) => !èPrincipale(m.tipo));
  return v.includi.every((a) => principali.some((m) => pastoHa(m, chiaveDi(a))) && !altri.some((m) => pastoHa(m, chiaveDi(a))));
};

const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
const ORDINE_TIPI = ["cena", "pranzo", "merenda", "spuntino", "colazione"];

/** Porta un piatto alle calorie volute, scalando quantità e valori nutrizionali: resta lo stesso piatto, in porzione diversa. */
export function scalaAlleCalorie(p: Pasto, kcal: number): Pasto {
  const energia = 4 * p.proteine + 4 * p.carboidrati + 9 * p.grassi; // si parte da ciò che il piatto contiene davvero
  const base = energia > 0 ? energia : p.kcal;
  if (!(base > 0) || !(kcal > 0)) return clone(p);
  const f = Math.min(2, Math.max(0.5, kcal / base));
  const r1 = (n: number) => Math.round(n * 10) / 10;
  const P = r1(p.proteine * f), C = r1(p.carboidrati * f), G = r1(p.grassi * f);
  const { manuale: _manuale, ...resto } = p;
  void _manuale;
  return { ...clone(resto), ingredienti: p.ingredienti.map((i) => ({ ...i, grammi: Math.max(5, Math.round((i.grammi * f) / 5) * 5) })), proteine: P, carboidrati: C, grassi: G, kcal: Math.round(4 * P + 4 * C + 9 * G), costoEuro: Math.round(p.costoEuro * (0.5 + 0.5 * f) * 100) / 100 };
}

export type OpzioniFrequenze = {
  /** Piatti veri tra cui scegliere quando serve un alimento che nel piano non c'è (l'IA non c'è, per esempio nell'anteprima). Con alimento "" si chiedono piatti qualunque. */
  candidati?: (tipo: string, alimento: string, vietati: string[]) => Pasto[];
};

export type EsitoFrequenze = {
  piano: Piano; note: string[]; rispettato: boolean; modificato: boolean;
  /** Giorni che, dopo i rimedi, ancora non rispettano i vincoli: li deve rifare l'IA. */
  giorniDaRifare: number[]; vincoli: VincoliGiorno[];
  /** Due obblighi si escludono (lo stesso alimento deve esserci e non esserci nello stesso giorno): inutile chiedere all'IA. */
  contraddittorio: boolean;
};

/** Flusso massimo (Edmonds-Karp) su un grafo piccolo; gli archi si possono abilitare a fasi senza perdere il flusso già passato. */
function creaFlusso(nodi: number, archi: { da: number; a: number; cap: number }[], s: number, t: number) {
  const verso: number[] = [], cap: number[] = [], adj: number[][] = Array.from({ length: nodi }, () => []);
  for (const e of archi) { adj[e.da].push(verso.length); verso.push(e.a); cap.push(e.cap); adj[e.a].push(verso.length); verso.push(e.da); cap.push(0); }
  return {
    abilita: (i: number, c: number) => { cap[2 * i] = c - cap[2 * i + 1]; },
    flusso: (i: number) => cap[2 * i + 1],
    corri: () => {
      for (;;) {
        const prec = new Array<number>(nodi).fill(-1), visto = new Array<boolean>(nodi).fill(false);
        visto[s] = true;
        const coda = [s];
        for (let q = 0; q < coda.length && !visto[t]; q++) {
          for (const e of adj[coda[q]]) if (cap[e] > 0 && !visto[verso[e]]) { visto[verso[e]] = true; prec[verso[e]] = e; coda.push(verso[e]); }
        }
        if (!visto[t]) break;
        for (let v = t; v !== s; v = verso[prec[v] ^ 1]) { cap[prec[v]] -= 1; cap[prec[v] ^ 1] += 1; }
      }
    },
  };
}

/**
 * Assegna gli alimenti obbligatori ai pasti, un piatto intero per volta, secondo la gerarchia dei pasti:
 * prima pranzo e cena (ripartendo ogni alimento tra i due), solo se non bastano la colazione, poi spuntino e merenda.
 * I pasti principali senza alimento obbligatorio restano com'erano (scelti dall'IA) o prendono un piatto neutro.
 * Usa solo piatti già nel piano o forniti da `candidati`; mai ingredienti aggiunti o tolti.
 */
function costruisciDaCapo(piano: Piano, frequenze: Frequenza[], giorni: number, opz: OpzioniFrequenze): Piano | null {
  const candidati = opz.candidati ?? (() => []);
  const R = regole(piano, frequenze, giorni), n = piano.giorni.length;
  const profilo = (m: Pasto) => R.flatMap((r, i) => (pastoHa(m, r.chiave) ? [i] : []));
  const cache = new Map<string, Pasto[]>();
  // piatti con quell'unico alimento obbligatorio (ri) oppure senza nessuno (null)
  const archivio = (tipo: string, ri: number | null): Pasto[] => {
    const chiave = `${tipo}|${ri}`;
    const gia = cache.get(chiave);
    if (gia) return gia;
    const dalPiano = piano.giorni.flatMap((g) => g.pasti.filter((m) => m.tipo === tipo));
    const visti = new Set<string>();
    const out = [...dalPiano, ...candidati(tipo, ri === null ? "" : R[ri].alimento, [])].filter((m) => {
      const pr = profilo(m);
      const ok = ri === null ? pr.length === 0 : pr.length === 1 && pr[0] === ri;
      if (!ok || visti.has(m.nome)) return false;
      visti.add(m.nome);
      return true;
    });
    cache.set(chiave, out);
    return out;
  };
  const attive = R.map((r, i) => ({ r, i })).filter((x) => x.r.k > 0);
  const richiesti = attive.reduce((t, x) => t + x.r.k, 0);
  const slot: { d: number; i: number; tipo: string }[] = [];
  piano.giorni.forEach((g, d) => g.pasti.forEach((m, i) => slot.push({ d, i, tipo: m.tipo })));
  // grafo: 0 = sorgente, 1 = pozzo, poi regole, poi (regola, giorno), poi pasti
  const nodoRegola = (a: number) => 2 + a;
  const nodoRG = (a: number, d: number) => 2 + attive.length + a * n + d;
  const nodoSlot = (x: number) => 2 + attive.length + attive.length * n + x;
  const archi: { da: number; a: number; cap: number }[] = [];
  const info: { x?: number; a?: number }[] = [];
  const aggiungi = (da: number, a: number, cap: number, i: { x?: number; a?: number } = {}) => { archi.push({ da, a, cap }); info.push(i); };
  attive.forEach(({ r, i }, a) => {
    aggiungi(0, nodoRegola(a), r.k);
    const base = giorniDistribuiti(r.k, n);
    const peso = (d: number) => 2 * Number(r.target.has(d)) + Number(base.includes(d)); // prima i giorni già scelti e bilanciati
    const ordine = Array.from({ length: n }, (_, d) => d).sort((x, y) => peso(y) - peso(x));
    for (const d of ordine) {
      const possibili = slot.map((sl, x) => ({ sl, x })).filter(({ sl }) => sl.d === d && archivio(sl.tipo, i).length > 0);
      if (!possibili.length) continue;
      aggiungi(nodoRegola(a), nodoRG(a, d), 1);
      for (const { x } of possibili) aggiungi(nodoRG(a, d), nodoSlot(x), 1, { x, a });
    }
  });
  const archiPozzo = slot.map((_, x) => { aggiungi(nodoSlot(x), 1, 0); return archi.length - 1; });
  const rete = creaFlusso(2 + attive.length + attive.length * n + slot.length, archi, 0, 1);
  const passato = () => archi.reduce((t, e, k) => t + (e.da === 0 ? rete.flusso(k) : 0), 0);
  // fasi: prima i pasti principali; colazione, spuntino e merenda si aprono solo se gli alimenti non ci stanno
  for (const livello of [0, 1, 2, 3]) {
    slot.forEach((sl, x) => { if (livelloPasto(sl.tipo) === livello) rete.abilita(archiPozzo[x], 1); });
    rete.corri();
    if (passato() >= richiesti) break;
  }
  if (passato() < richiesti) return null;

  const assegnati = new Map<number, number>(); // pasto (indice di slot) -> regola
  archi.forEach((_, k) => { const x = info[k].x; if (x !== undefined && rete.flusso(k) === 1) assegnati.set(x, attive[info[k].a as number].i); });

  // ogni alimento va diviso tra pranzo e cena: si scambiano i pasti dello stesso giorno finché lo squilibrio non scende
  const sbilancio = () => attive.reduce((t, { i }) => {
    let p = 0, c = 0;
    for (const [x, ri] of assegnati) if (ri === i) { if (slot[x].tipo === "pranzo") p++; else if (slot[x].tipo === "cena") c++; }
    return t + Math.abs(p - c);
  }, 0);
  for (let giro = 0; giro < 40; giro++) {
    let migliorato = false;
    for (const [x, ri] of [...assegnati]) {
      if (!èPrincipale(slot[x].tipo)) continue;
      const y = slot.findIndex((sl) => sl.d === slot[x].d && èPrincipale(sl.tipo) && sl.tipo !== slot[x].tipo);
      if (y < 0 || archivio(slot[y].tipo, ri).length === 0) continue;
      const altro = assegnati.get(y);
      if (altro !== undefined && archivio(slot[x].tipo, altro).length === 0) continue;
      const prima = sbilancio();
      assegnati.set(y, ri);
      if (altro !== undefined) assegnati.set(x, altro); else assegnati.delete(x);
      if (sbilancio() < prima) { migliorato = true; break; }
      assegnati.set(x, ri);
      if (altro !== undefined) assegnati.set(y, altro); else assegnati.delete(y);
    }
    if (!migliorato) break;
  }

  const nuovo = clone(piano);
  const alimentiDelGiorno: Set<number>[] = Array.from({ length: n }, () => new Set<number>());
  for (const [x, ri] of assegnati) alimentiDelGiorno[slot[x].d].add(ri);
  const usati = new Map<string, number>();
  // si preferisce un piatto che non ripete alimenti già presenti negli altri pasti dello stesso giorno, poi quello meno usato
  const piuNuovo = (lista: Pasto[], d: number, i: number) => {
    const altri = nuovo.giorni[d].pasti.filter((_, j) => j !== i);
    const tutti = nuovo.giorni.flatMap((g) => g.pasti);
    // poi si preferisce l'ingrediente principale meno usato nel piano (varietà: tutti i legumi, tutte le carni, tutti i pesci), poi il piatto meno usato
    return [...lista].sort((a, b) => alimentiInComune(a, altri) - alimentiInComune(b, altri) || usoIngredientiPrincipali(a, tutti) - usoIngredientiPrincipali(b, tutti) || (usati.get(a.nome) ?? 0) - (usati.get(b.nome) ?? 0))[0];
  };
  const metti = (d: number, i: number, dalla: Pasto) => {
    const attuale = piano.giorni[d].pasti[i];
    nuovo.giorni[d].pasti[i] = dalla.nome === attuale.nome ? clone(attuale) : scalaAlleCalorie(dalla, attuale.kcal);
    usati.set(dalla.nome, (usati.get(dalla.nome) ?? 0) + 1);
  };
  slot.forEach((sl, x) => {
    const attuale = piano.giorni[sl.d].pasti[sl.i];
    const ri = assegnati.get(x);
    if (ri !== undefined) {
      const pr = profilo(attuale);
      metti(sl.d, sl.i, pr.length === 1 && pr[0] === ri ? attuale : piuNuovo(archivio(sl.tipo, ri), sl.d, sl.i));
    }
  });
  for (let x = 0; x < slot.length; x++) {
    if (assegnati.has(x)) continue;
    const { d, i, tipo } = slot[x], attuale = piano.giorni[d].pasti[i], pr = profilo(attuale);
    const leciti = pr.every((r) => alimentiDelGiorno[d].has(r));
    // un pasto libero senza alimenti obbligatori resta com'è (lo ha scelto l'IA); se ne contiene uno, ogni presenza è già contata altrove: si sostituisce con un piatto neutro
    if (pr.length === 0) { usati.set(attuale.nome, (usati.get(attuale.nome) ?? 0) + 1); continue; }
    const neutri = archivio(tipo, null);
    if (neutri.length) metti(d, i, piuNuovo(neutri, d, i));
    else if (!(leciti && èPrincipale(tipo))) return null;
  }
  return frequenzeRispettate(nuovo, frequenze, giorni) ? nuovo : null;
}

/**
 * Riorganizza il piano perché ogni alimento compaia nel numero esatto di giorni richiesto, senza alterare piatti.
 * Mosse, tenute solo se migliorano la situazione senza peggiorare nessun altro obbligo:
 *  1. scambio di piatti dello stesso tipo tra un giorno in eccesso e uno che ne ha bisogno;
 *  2. nei giorni in eccesso, il piatto con l'alimento è sostituito da un altro piatto già presente nel piano, senza l'alimento;
 *  3. nei giorni che ne hanno bisogno, un piatto dell'archivio (se fornito) con l'alimento prende il posto di un piatto dello stesso tipo.
 */
export function rispettaFrequenze(piano: Piano, frequenze: Frequenza[], giorni: number, opz: OpzioniFrequenze = {}): EsitoFrequenze {
  const vincoli = vincoliPerGiorno(piano, frequenze, giorni);
  const contraddittorio = vincoli.some((v) => v.includi.some((a) => v.escludi.some((b) => chiaveDi(a) === chiaveDi(b))));
  if (frequenzeRispettate(piano, frequenze, giorni)) return { piano, note: [], rispettato: true, modificato: false, giorniDaRifare: [], vincoli, contraddittorio };

  const R = regole(piano, frequenze, giorni);
  const costruito = costruisciDaCapo(piano, frequenze, giorni, opz);
  if (costruito) return { piano: costruito, note: notePerPiano(R, piano, costruito), rispettato: true, modificato: true, giorniDaRifare: [], vincoli, contraddittorio };
  const p = clone(piano), n = p.giorni.length;
  // Punteggio: ogni giorno giusto vale 1000; in più, nei giorni in cui un alimento non deve esserci, ogni piatto che lo contiene toglie 1.
  // Così anche togliere il primo di due piatti sbagliati è un passo avanti.
  const punteggio = () => R.reduce((tot, r) => tot + p.giorni.reduce((a, g, d) =>
    a + (r.target.has(d) === giornoHa(g, r.chiave) ? 1000 : 0) - (r.target.has(d) ? 0 : g.pasti.filter((m) => pastoHa(m, r.chiave)).length), 0), 0);
  const perfetto = R.length * n * 1000;
  const vietatiIn = (d: number) => R.filter((r) => !r.target.has(d)).map((r) => r.alimento);
  const senzaVietati = (c: Pasto, vietati: string[]) => !vietati.some((v) => pastoHa(c, chiaveDi(v)));
  const provaMossa = (applica: () => (() => void) | null): boolean => {
    const prima = punteggio();
    const annulla = applica();
    if (!annulla) return false;
    if (punteggio() > prima) return true;
    annulla();
    return false;
  };
  const scambia = (d1: number, i1: number, d2: number, i2: number) => {
    const a = p.giorni[d1].pasti[i1], b = p.giorni[d2].pasti[i2];
    p.giorni[d1].pasti[i1] = b; p.giorni[d2].pasti[i2] = a;
    return () => { p.giorni[d1].pasti[i1] = a; p.giorni[d2].pasti[i2] = b; };
  };
  const sostituisci = (d: number, i: number, nuovo: Pasto) => {
    const vecchio = p.giorni[d].pasti[i];
    p.giorni[d].pasti[i] = nuovo;
    return () => { p.giorni[d].pasti[i] = vecchio; };
  };

  for (let passata = 0; passata < 8 && punteggio() < perfetto; passata++) {
    let cambiato = false;
    for (const r of R) {
      const S = () => giorniCon(p, r.chiave);
      // 1) scambi tra giorni
      for (const d of [...r.target].filter((x) => !S().includes(x))) {
        for (const e of S().filter((x) => !r.target.has(x))) {
          let fatto = false;
          for (let ie = 0; ie < p.giorni[e].pasti.length && !fatto; ie++) {
            if (!pastoHa(p.giorni[e].pasti[ie], r.chiave)) continue;
            for (let id = 0; id < p.giorni[d].pasti.length && !fatto; id++) {
              if (p.giorni[d].pasti[id].tipo !== p.giorni[e].pasti[ie].tipo || pastoHa(p.giorni[d].pasti[id], r.chiave)) continue;
              fatto = provaMossa(() => scambia(e, ie, d, id));
            }
          }
          if (fatto) { cambiato = true; break; }
        }
      }
      // 2) nei giorni in eccesso: un altro piatto del piano, senza l'alimento
      for (const e of S().filter((x) => !r.target.has(x))) {
        for (let ie = 0; ie < p.giorni[e].pasti.length; ie++) {
          const m = p.giorni[e].pasti[ie];
          if (!pastoHa(m, r.chiave)) continue;
          const usati = new Set(p.giorni.flatMap((g) => g.pasti.map((x) => x.nome)));
          const sost = p.giorni.flatMap((g, altro) => (altro === e ? [] : g.pasti.filter((x) => x.tipo === m.tipo && !pastoHa(x, r.chiave))))
            .sort((a, b) => Number(usati.has(a.nome)) - Number(usati.has(b.nome)));
          let fatto = false;
          for (const x of sost) if (provaMossa(() => sostituisci(e, ie, scalaAlleCalorie(x, m.kcal)))) { fatto = true; break; }
          // se il piatto va tolto ma quel giorno serve un altro alimento obbligatorio, si cerca un piatto vero che lo abbia
          if (!fatto && opz.candidati) {
            for (const richiesto of R.filter((x) => x !== r && x.target.has(e))) {
              const cand = opz.candidati(m.tipo, richiesto.alimento, vietatiIn(e)).filter((c) => pastoHa(c, richiesto.chiave) && !pastoHa(c, r.chiave) && !senzaVietati(c, vietatiIn(e)));
              for (const c of cand) if (provaMossa(() => sostituisci(e, ie, scalaAlleCalorie(c, m.kcal)))) { fatto = true; break; }
              if (fatto) break;
            }
          }
          // altrimenti un qualunque piatto neutro dell'archivio, che non contenga alimenti vietati quel giorno
          if (!fatto && opz.candidati) {
            const usati = new Set(p.giorni.flatMap((g) => g.pasti.map((x) => x.nome)));
            const neutri = opz.candidati(m.tipo, "", vietatiIn(e)).filter((c) => !pastoHa(c, r.chiave) && senzaVietati(c, vietatiIn(e)))
              .sort((a, b) => Number(usati.has(a.nome)) - Number(usati.has(b.nome)));
            for (const c of neutri) if (provaMossa(() => sostituisci(e, ie, scalaAlleCalorie(c, m.kcal)))) { fatto = true; break; }
          }
          if (fatto) cambiato = true;
        }
      }
      // 3) giorni che ne hanno bisogno: un piatto dell'archivio con l'alimento
      if (opz.candidati) {
        for (const d of [...r.target].filter((x) => !S().includes(x))) {
          let fatto = false;
          for (const tipo of ORDINE_TIPI) {
            for (let i = 0; i < p.giorni[d].pasti.length && !fatto; i++) {
              const m = p.giorni[d].pasti[i];
              if (m.tipo !== tipo) continue;
              const usati = new Set(p.giorni.flatMap((g) => g.pasti.map((x) => x.nome)));
              const cand = opz.candidati(tipo, r.alimento, vietatiIn(d)).filter((c) => pastoHa(c, r.chiave) && senzaVietati(c, vietatiIn(d)))
                .sort((a, b) => Number(usati.has(a.nome)) - Number(usati.has(b.nome)));
              for (const c of cand) if (provaMossa(() => sostituisci(d, i, scalaAlleCalorie(c, m.kcal)))) { fatto = true; cambiato = true; break; }
            }
            if (fatto) break;
          }
        }
      }
    }
    if (!cambiato) break;
  }

  const rispettato = frequenzeRispettate(p, frequenze, giorni);
  const giorniDaRifare = p.giorni.flatMap((g, d) => (giornoRispetta(g, vincoli[d]) ? [] : [d]));
  return { piano: p, note: notePerPiano(R, piano, p), rispettato, modificato: true, giorniDaRifare: rispettato ? [] : giorniDaRifare, vincoli, contraddittorio };
}

/** Frasi sugli obblighi che il sistema ha fatto rispettare spostando piatti. */
function notePerPiano(R: Regola[], prima: Piano, dopo: Piano): string[] {
  return R.flatMap((r) => {
    const d = giorniCon(dopo, r.chiave), p = giorniCon(prima, r.chiave);
    if (d.join() === p.join() || d.length !== r.k) return [];
    return [r.k === 0 ? `Obbligo rispettato: «${r.alimento}» non compare in nessun giorno.`
      : `Obbligo rispettato: «${r.alimento}» compare in esattamente ${r.k} ${r.k === 1 ? "giorno" : "giorni"} (${d.map((x) => dopo.giorni[x].nome).join(", ")}).`];
  });
}

/** Frasi che dicono dove compare ogni alimento obbligatorio (per le note mostrate all'utente). */
export function descriviObblighi(piano: Piano, frequenze: Frequenza[], giorni: number): string[] {
  return regole(piano, frequenze, giorni).map((r) => {
    const d = giorniCon(piano, r.chiave);
    return d.length === 0 ? `Obbligo rispettato: «${r.alimento}» non compare in nessun giorno.`
      : `Obbligo rispettato: «${r.alimento}» compare in esattamente ${d.length} ${d.length === 1 ? "giorno" : "giorni"} (${d.map((x) => piano.giorni[x].nome).join(", ")}).`;
  });
}
