import type { Piano } from "./schema";

/**
 * Frequenze obbligatorie: un alimento deve comparire in esattamente N giorni del piano.
 * La rispettiamo noi, non l'IA: dopo la generazione il piano si riorganizza finché la regola è vera.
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
export const pastoHa = (p: Pasto, chiave: string): boolean => p.ingredienti.some((i) => testoIngrediente(i).includes(chiave));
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
  if (S.length === 0) return giorniDistribuiti(k, n); // l'alimento non c'è ancora: giorni ben spaziati
  const T = [...S];
  while (T.length < k) { // si aggiunge il giorno più lontano da quelli già presenti
    let migliore = -1, distanza = -1;
    for (let d = 0; d < n; d++) {
      if (T.includes(d)) continue;
      const dist = T.length ? Math.min(...T.map((t) => Math.abs(t - d))) : n;
      if (dist > distanza) { distanza = dist; migliore = d; }
    }
    T.push(migliore);
  }
  return T.sort((a, b) => a - b);
}

const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
const ORDINE_AGGIUNTA = ["cena", "pranzo", "merenda", "spuntino", "colazione"];

/**
 * Riorganizza il piano perché ogni alimento compaia nel numero esatto di giorni richiesto.
 * Ordine dei rimedi, dal più naturale al più sbrigativo:
 *  1. si scambiano pasti dello stesso tipo tra giorni (il pasto con l'alimento va dove serve);
 *  2. nei giorni in cui l'alimento non deve esserci, il pasto si sostituisce con uno dello stesso tipo preso da un altro giorno;
 *  3. se non basta, si toglie l'ingrediente (e si aggiunge dove manca).
 * Non cambia nulla se le frequenze sono già rispettate. Restituisce anche cosa è stato fatto.
 */
export function rispettaFrequenze(piano: Piano, frequenze: Frequenza[], giorni: number): { piano: Piano; note: string[]; rispettato: boolean; modificato: boolean } {
  const lista = frequenze.map((f) => ({ ...f, chiave: chiaveDi(f.alimento), alimento: f.alimento.trim() })).filter((f) => f.chiave);
  if (frequenzeRispettate(piano, frequenze, giorni)) return { piano, note: [], rispettato: true, modificato: false };

  const p = clone(piano), n = p.giorni.length;
  const atteso = (f: (typeof lista)[number]) => Math.min(giorniAttesi(f.volteSettimana, giorni), n);
  const tutte = () => lista.every((f) => giorniCon(p, f.chiave).length === atteso(f));

  for (let passata = 0; passata < 6 && !tutte(); passata++) {
    for (const f of lista) {
      const k = atteso(f);
      if (giorniCon(p, f.chiave).length === k) continue;
      const S = giorniCon(p, f.chiave), T = giorniTarget(S, k, n);
      const sovrappiu = S.filter((d) => !T.includes(d)), mancanti = T.filter((d) => !S.includes(d));

      // 1) scambi: il pasto con l'alimento va dal giorno in eccesso al giorno che ne ha bisogno
      for (const d of mancanti) {
        let fatto = false;
        for (const e of sovrappiu) {
          for (let ie = 0; ie < p.giorni[e].pasti.length && !fatto; ie++) {
            const me = p.giorni[e].pasti[ie];
            if (!pastoHa(me, f.chiave)) continue;
            const id = p.giorni[d].pasti.findIndex((x) => x.tipo === me.tipo && !pastoHa(x, f.chiave));
            if (id < 0) continue;
            [p.giorni[e].pasti[ie], p.giorni[d].pasti[id]] = [p.giorni[d].pasti[id], me];
            fatto = true;
          }
          if (fatto) break;
        }
      }
      // 2) giorni in eccesso: il pasto con l'alimento si sostituisce con un pasto dello stesso tipo senza l'alimento
      for (const e of giorniCon(p, f.chiave).filter((d) => !T.includes(d))) {
        p.giorni[e].pasti = p.giorni[e].pasti.map((m) => {
          if (!pastoHa(m, f.chiave)) return m;
          for (let altro = 0; altro < n; altro++) {
            if (altro === e) continue;
            const sost = p.giorni[altro].pasti.find((x) => x.tipo === m.tipo && !lista.some((g) => g.volteSettimana === 0 && pastoHa(x, g.chiave)) && !pastoHa(x, f.chiave));
            if (sost) return clone(sost);
          }
          return m;
        });
      }
    }
  }

  // 3) rimedio finale, che funziona sempre: si toglie l'ingrediente dove non deve esserci, si aggiunge dove manca
  const dettagli: string[] = [];
  for (const f of lista) {
    const k = atteso(f);
    if (giorniCon(p, f.chiave).length === k) continue;
    const S = giorniCon(p, f.chiave), T = giorniTarget(S, k, n);
    for (const e of S.filter((d) => !T.includes(d))) {
      for (const m of p.giorni[e].pasti) {
        if (!pastoHa(m, f.chiave)) continue;
        m.ingredienti = m.ingredienti.filter((i) => !testoIngrediente(i).includes(f.chiave));
        dettagli.push(`Per rispettare l'obbligo su «${f.alimento}» ho tolto l'ingrediente da «${m.nome}» (${p.giorni[e].nome}, ${m.tipo}): controlla nome e procedimento con «Modifica».`);
        m.nome = `${m.nome} (senza ${f.alimento.toLowerCase()})`.slice(0, 200); // il nome dice ciò che il piatto contiene davvero
        if (!m.ingredienti.length) m.ingredienti = [{ nome: "verdure di stagione", grammi: 200, categoria: "verdura" }];
      }
    }
    for (const d of T.filter((x) => !S.includes(x))) {
      const pasti = p.giorni[d].pasti;
      const m = ORDINE_AGGIUNTA.map((t) => pasti.find((x) => x.tipo === t)).find(Boolean) ?? pasti[0];
      if (m) {
        m.ingredienti = [...m.ingredienti, { nome: f.alimento.toLowerCase(), grammi: 100, categoria: f.chiave }];
        dettagli.push(`Per rispettare l'obbligo su «${f.alimento}» ho aggiunto «${f.alimento.toLowerCase()} 100 g» a «${m.nome}» (${p.giorni[d].nome}, ${m.tipo}): sistema le quantità con «Modifica».`);
        m.nome = `${m.nome} (con ${f.alimento.toLowerCase()})`.slice(0, 200);
      }
    }
  }

  const rispettato = frequenzeRispettate(p, frequenze, giorni);
  const note = lista.flatMap((f) => {
    const dopo = giorniCon(p, f.chiave), prima = giorniCon(piano, f.chiave);
    if (dopo.join() === prima.join()) return [];
    const k = atteso(f);
    return [k === 0 ? `Obbligo rispettato: «${f.alimento}» non compare in nessun giorno.`
      : `Obbligo rispettato: «${f.alimento}» compare in esattamente ${k} ${k === 1 ? "giorno" : "giorni"} (${dopo.map((d) => p.giorni[d].nome).join(", ")}).`];
  });
  return { piano: p, note: [...note, ...dettagli], rispettato, modificato: true };
}
