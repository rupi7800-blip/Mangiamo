import type { Piano } from "./schema";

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
const FORMAGGI = ["formagg", "mozzarella", "ricotta", "feta", "parmigian", "grana", "pecorino", "scamorza", "provola", "stracchino", "burrata", "gorgonzola", "asiago", "caprino", "mascarpone", "emmental", "fontina", "taleggio", "fiocchi di latte", "primosale", "halloumi", "cottage"];
/** Parole da cercare per un alimento richiesto: i nomi generici (formaggi, uovo…) comprendono i prodotti veri. */
const termini = (chiave: string): string[] => {
  if (chiave === "formaggi" || chiave === "formaggio") return FORMAGGI;
  if (chiave === "uovo") return ["uova", "uovo"];
  if (chiave === "legume") return ["legum"];
  if (chiave === "pesci") return ["pesce"];
  return [chiave];
};
export const pastoHa = (p: Pasto, chiave: string): boolean => { const t = termini(chiave); return p.ingredienti.some((i) => { const x = testoIngrediente(i); return t.some((w) => x.includes(w)); }); };
export const giornoHa = (g: Giorno, chiave: string): boolean => g.pasti.some((p) => pastoHa(p, chiave));
const giorniCon = (piano: Piano, chiave: string): number[] => piano.giorni.flatMap((g, i) => (giornoHa(g, chiave) ? [i] : []));
const chiaveDi = (a: string) => a.trim().toLowerCase();

/** Tutte le frequenze sono esattamente quelle richieste? */
export function frequenzeRispettate(piano: Piano, frequenze: Frequenza[], giorni: number): boolean {
  return frequenze.every((f) => {
    const k = giorniAttesi(f.volteSettimana, giorni), c = chiaveDi(f.alimento);
    return !c || giorniCon(piano, c).length === Math.min(k, piano.giorni.length);
  });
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

export type VincoliGiorno = { includi: string[]; escludi: string[] };

type Regola = { alimento: string; chiave: string; k: number; target: Set<number> };

/**
 * Giorni in cui ogni alimento deve esserci, scelti una volta sola dal piano di partenza.
 * Gli alimenti che hanno già abbastanza giorni si fissano per primi; gli altri finiscono nei giorni meno carichi,
 * così due alimenti diversi non vengono pretesi nello stesso giorno se si può evitare (un giorno ha pochi pasti principali).
 */
function regole(piano: Piano, frequenze: Frequenza[], giorni: number): Regola[] {
  const n = piano.giorni.length;
  const elenco = frequenze.map((f, indice) => ({ indice, alimento: f.alimento.trim(), chiave: chiaveDi(f.alimento), volte: f.volteSettimana })).filter((f) => f.chiave)
    .map((f) => ({ ...f, k: Math.min(giorniAttesi(f.volte, giorni), n), S: giorniCon(piano, f.chiave) }));
  const carico = new Array<number>(n).fill(0);
  const scelti = new Map<number, number[]>();
  const fissa = (f: (typeof elenco)[number], T: number[]) => { scelti.set(f.indice, T); T.forEach((d) => { carico[d]++; }); };
  for (const f of elenco.filter((x) => x.S.length >= x.k)) fissa(f, giorniTarget(f.S, f.k, n));
  for (const f of elenco.filter((x) => x.S.length < x.k)) {
    const base = giorniTarget(f.S, f.k, n);
    if (base.every((d) => carico[d] === 0 || f.S.includes(d))) { fissa(f, base); continue; }
    const T = [...f.S];
    while (T.length < f.k) {
      let migliore = -1, punteggio = -Infinity;
      for (let d = 0; d < n; d++) {
        if (T.includes(d)) continue;
        const dist = T.length ? Math.min(...T.map((t) => Math.abs(t - d))) : 0;
        const p = -1000 * carico[d] + dist + (base.includes(d) ? 0.5 : 0);
        if (p > punteggio) { punteggio = p; migliore = d; }
      }
      T.push(migliore);
    }
    fissa(f, T.sort((x, y) => x - y));
  }
  return elenco.sort((x, y) => x.indice - y.indice).map((f) => ({ alimento: f.alimento, chiave: f.chiave, k: f.k, target: new Set(scelti.get(f.indice) ?? []) }));
}

/** Per ogni giorno: cosa deve contenere e cosa non deve contenere, per rispettare tutti gli obblighi. */
export function vincoliPerGiorno(piano: Piano, frequenze: Frequenza[], giorni: number): VincoliGiorno[] {
  const R = regole(piano, frequenze, giorni);
  return piano.giorni.map((_, d) => ({
    includi: R.filter((r) => r.target.has(d)).map((r) => r.alimento),
    escludi: R.filter((r) => !r.target.has(d)).map((r) => r.alimento),
  }));
}

/** Un giorno rispetta i vincoli? (tutto ciò che deve esserci c'è, nulla di ciò che non deve esserci) */
export const giornoRispetta = (g: Giorno, v: VincoliGiorno): boolean =>
  v.includi.every((a) => giornoHa(g, chiaveDi(a))) && v.escludi.every((a) => !giornoHa(g, chiaveDi(a)));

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

/** Flusso massimo (Edmonds-Karp) su un grafo piccolo; restituisce il flusso passato su ogni arco. */
function flussoMassimo(nodi: number, archi: { da: number; a: number; cap: number }[], s: number, t: number): number[] {
  const verso: number[] = [], cap: number[] = [], adj: number[][] = Array.from({ length: nodi }, () => []);
  for (const e of archi) { adj[e.da].push(verso.length); verso.push(e.a); cap.push(e.cap); adj[e.a].push(verso.length); verso.push(e.da); cap.push(0); }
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
  return archi.map((_, i) => cap[2 * i + 1]);
}

/**
 * Costruisce i pasti principali (pranzo e cena) assegnando a ciascun alimento obbligatorio i suoi giorni,
 * un piatto intero per volta: serve quando gli alimenti sono tanti (per esempio 14 per 14 pasti) e i piccoli spostamenti non bastano.
 * Usa solo piatti già nel piano o forniti da `candidati`; mai ingredienti aggiunti o tolti.
 */
function costruisciDaCapo(piano: Piano, frequenze: Frequenza[], giorni: number, opz: OpzioniFrequenze): Piano | null {
  if (!opz.candidati) return null;
  const candidati = opz.candidati;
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
  const principali = (g: Giorno) => g.pasti.flatMap((m, i) => (m.tipo === "pranzo" || m.tipo === "cena" ? [i] : []));
  const attive = R.map((r, i) => ({ r, i })).filter((x) => x.r.k > 0);
  // grafo: 0 = sorgente, 1 = pozzo, poi regole, poi (regola, giorno), poi pasti principali
  const nodoRegola = (a: number) => 2 + a;
  const nodoRG = (a: number, d: number) => 2 + attive.length + a * n + d;
  const slot: { d: number; i: number }[] = [];
  piano.giorni.forEach((g, d) => principali(g).forEach((i) => slot.push({ d, i })));
  const nodoSlot = (x: number) => 2 + attive.length + attive.length * n + x;
  const archi: { da: number; a: number; cap: number; tipo: "rg" | "slot"; a_: number; d_: number; x_?: number }[] = [];
  attive.forEach(({ r, i }, a) => {
    archi.push({ da: 0, a: nodoRegola(a), cap: r.k, tipo: "rg", a_: a, d_: -1 });
    const base = giorniDistribuiti(r.k, n);
    const ordine = Array.from({ length: n }, (_, d) => d).sort((x, y) => Number(base.includes(y)) - Number(base.includes(x)));
    for (const d of ordine) {
      const possibili = slot.map((sl, x) => ({ sl, x })).filter(({ sl }) => sl.d === d && archivio(piano.giorni[d].pasti[sl.i].tipo, i).length > 0);
      if (!possibili.length) continue;
      archi.push({ da: nodoRegola(a), a: nodoRG(a, d), cap: 1, tipo: "rg", a_: a, d_: d });
      for (const { x } of possibili) archi.push({ da: nodoRG(a, d), a: nodoSlot(x), cap: 1, tipo: "slot", a_: a, d_: d, x_: x });
    }
  });
  slot.forEach((_, x) => archi.push({ da: nodoSlot(x), a: 1, cap: 1, tipo: "slot", a_: -1, d_: -1 }));
  const richiesti = attive.reduce((t, x) => t + x.r.k, 0);
  const flusso = flussoMassimo(2 + attive.length + attive.length * n + slot.length, archi, 0, 1);
  const passato = archi.reduce((t, e, k) => t + (e.da === 0 ? flusso[k] : 0), 0);
  if (passato < richiesti) return null;

  const nuovo = clone(piano);
  const assegnati = new Map<number, number>(); // pasto (indice di slot) -> regola
  const alimentiDelGiorno: Set<number>[] = Array.from({ length: n }, () => new Set<number>());
  archi.forEach((e, k) => {
    if (flusso[k] === 1 && e.tipo === "slot" && e.x_ !== undefined) { assegnati.set(e.x_, attive[e.a_].i); alimentiDelGiorno[e.d_].add(attive[e.a_].i); }
  });
  const usati = new Map<string, number>();
  const piuNuovo = (lista: Pasto[]) => [...lista].sort((a, b) => (usati.get(a.nome) ?? 0) - (usati.get(b.nome) ?? 0))[0];
  const metti = (d: number, i: number, dalla: Pasto) => {
    const attuale = piano.giorni[d].pasti[i];
    nuovo.giorni[d].pasti[i] = dalla.nome === attuale.nome ? clone(attuale) : scalaAlleCalorie(dalla, attuale.kcal);
    usati.set(dalla.nome, (usati.get(dalla.nome) ?? 0) + 1);
  };
  for (const [x, ri] of assegnati) {
    const { d, i } = slot[x];
    metti(d, i, piuNuovo(archivio(piano.giorni[d].pasti[i].tipo, ri)));
  }
  for (let d = 0; d < n; d++) {
    for (let i = 0; i < piano.giorni[d].pasti.length; i++) {
      if ([...assegnati.keys()].some((x) => slot[x].d === d && slot[x].i === i)) continue;
      const m = piano.giorni[d].pasti[i];
      if (profilo(m).every((r) => alimentiDelGiorno[d].has(r))) { usati.set(m.nome, (usati.get(m.nome) ?? 0) + 1); continue; }
      const neutri = archivio(m.tipo, null);
      if (!neutri.length) return null;
      metti(d, i, piuNuovo(neutri));
    }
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

  // se i piccoli spostamenti non bastano (per esempio con molti alimenti obbligatori), si assegnano gli alimenti ai pasti da capo
  const costruito = frequenzeRispettate(p, frequenze, giorni) ? null : costruisciDaCapo(piano, frequenze, giorni, opz);
  const finale = costruito ?? p;
  const rispettato = frequenzeRispettate(finale, frequenze, giorni);
  const giorniDaRifare = finale.giorni.flatMap((g, d) => (giornoRispetta(g, vincoli[d]) ? [] : [d]));
  const note = R.flatMap((r) => {
    const dopo = giorniCon(finale, r.chiave), prima = giorniCon(piano, r.chiave);
    if (dopo.join() === prima.join() || dopo.length !== r.k) return [];
    return [r.k === 0 ? `Obbligo rispettato: «${r.alimento}» non compare in nessun giorno.`
      : `Obbligo rispettato: «${r.alimento}» compare in esattamente ${r.k} ${r.k === 1 ? "giorno" : "giorni"} (${dopo.map((d) => finale.giorni[d].nome).join(", ")}).`];
  });
  return { piano: finale, note, rispettato, modificato: true, giorniDaRifare: rispettato ? [] : giorniDaRifare, vincoli, contraddittorio };
}

/** Frasi che dicono dove compare ogni alimento obbligatorio (per le note mostrate all'utente). */
export function descriviObblighi(piano: Piano, frequenze: Frequenza[], giorni: number): string[] {
  return regole(piano, frequenze, giorni).map((r) => {
    const d = giorniCon(piano, r.chiave);
    return d.length === 0 ? `Obbligo rispettato: «${r.alimento}» non compare in nessun giorno.`
      : `Obbligo rispettato: «${r.alimento}» compare in esattamente ${d.length} ${d.length === 1 ? "giorno" : "giorni"} (${d.map((x) => piano.giorni[x].nome).join(", ")}).`;
  });
}
