import type { Piano, Richiesta } from "./schema";
import type { Macro } from "./nutrition";
import { kcalPerPasto, metabolismoBasale } from "./nutrition";
import { valutaQualita } from "./qualita";
import { giornoHa } from "./frequenze";
import { fuoriStagione, NOME_ZONA } from "./stagione";
import { trovaDaEvitare } from "./da-evitare";
import { giaProposti, ingredientiTroppoRipetuti, ingredientiDiFila } from "./varieta";
import { pastiDaFile } from "./piani-esempio";
import { coperturaAlimenti } from "./copertura";
import { fontiPasti, minimoDaFile, NOMI_PRIORITA } from "./priorita";

export type Avviso = { gravita: "info" | "attenzione" | "grave"; testo: string };

const media = (n: number[]) => (n.length ? n.reduce((a, b) => a + b, 0) / n.length : 0);
const scarto = (valore: number, obiettivo: number) => (obiettivo ? (valore - obiettivo) / obiettivo : 0);

/** Controlla il piano rispetto agli obiettivi e ai vincoli. Funzione pura, niente IA. */
export function analizzaPiano(
  piano: Piano, r: Richiesta, obiettivo: Macro, limiteProteineG?: number,
): Avviso[] {
  const avvisi: Avviso[] = [];
  const g = piano.giorni;
  if (g.length !== r.giorni)
    avvisi.push({ gravita: "grave", testo: `Il piano ha ${g.length} giorni invece di ${r.giorni}: deve avere esattamente i giorni richiesti, da Lunedì in poi.` });
  // Ogni giorno deve avere esattamente i pasti richiesti (colazione, spuntino, pranzo, ...).
  const richiesti = new Set<string>(r.pastiPerGiorno);
  for (const giorno of g) {
    const presenti = new Set(giorno.pasti.map((p) => p.tipo));
    const mancano = [...richiesti].filter((t) => !presenti.has(t));
    // I pasti scritti o modificati dall'utente non sono mai "in più": li ha voluti lui.
    const inPiu = [...new Set(giorno.pasti.filter((p) => !p.manuale).map((p) => p.tipo))].filter((t) => !richiesti.has(t));
    if (mancano.length) avvisi.push({ gravita: "attenzione", testo: `${giorno.nome}: mancano ${mancano.join(", ")}.` });
    if (inPiu.length) avvisi.push({ gravita: "attenzione", testo: `${giorno.nome}: pasti non richiesti (${inPiu.join(", ")}).` });
  }
  // Alimenti e piatti che la persona non vuole: è un obbligo, non un consiglio.
  for (const x of trovaDaEvitare(piano, r.daEvitare ?? []).slice(0, 10))
    avvisi.push({ gravita: "grave", testo: `${x.giorno}, ${x.pasto}: contiene «${x.voce}», che non vuoi mangiare. Scegli un altro piatto.` });
  // Varietà: niente piatti dei piani precedenti e niente ingredienti principali ripetuti troppo spesso nella settimana.
  // File dell'utente: i suoi piatti devono ritrovarsi nel piano (e non contano come «già proposti»).
  const daFile = pastiDaFile(piano, r.pianiEsempio);
  if (daFile.totale > 0) {
    // Il minimo dipende dalla priorità scelta, ma non supera i piatti diversi che l'utente ha (un piatto non si ripete).
    const minimo = minimoDaFile(daFile.totale, daFile.piattiDiversi, r.priorita);
    avvisi.push(daFile.usati >= minimo
      ? { gravita: "info", testo: `Dai tuoi file: ${daFile.usati} pasti su ${daFile.totale} riprendono i piatti che hai caricato.` }
      : { gravita: "attenzione", testo: `Dai tuoi file: solo ${daFile.usati} pasti su ${daFile.totale} riprendono i piatti che hai caricato (almeno ${minimo}): usa di più i suoi piatti, con gli stessi ingredienti principali.` });
  }
  // Da dove vengono i pasti: informazione (non fa rifare il piano).
  if (r.priorita !== "ia" || daFile.totale > 0) {
    const f = fontiPasti(piano, daFile.dove, [...(r.archivioAlimenti ?? []).map((a) => a.nome), ...r.ingredienti]);
    if (f.totale > 0)
      avvisi.push({ gravita: "info", testo: `Fonti dei pasti (${NOMI_PRIORITA[r.priorita].ordine}): ${f.file} dai tuoi file, ${f.archivio} dagli alimenti del tuo archivio, ${f.altro} completati con web o IA.` });
  }
  for (const x of giaProposti(piano, r.piattiRecenti ?? []).filter((x) => !daFile.dove.includes(x.dove)).slice(0, 6))
    avvisi.push({ gravita: "attenzione", testo: `${x.dove}: «${x.nome}» c'era già nei piani precedenti: proponi un piatto nuovo.` });
  for (const x of ingredientiTroppoRipetuti(piano).slice(0, 6))
    // Solo fonti proteiche, pasta e riso fanno rifare il piano all'IA (non con frequenze obbligatorie, che hanno la precedenza); gli altri ingredienti sono un'indicazione.
    avvisi.push({ gravita: x.principale && !r.frequenzeTassative ? "attenzione" : "info", testo: `«${x.alimento}» compare in ${x.volte} pasti nella settimana (al massimo ${x.massimo}): varia gli ingredienti principali.` });
  for (const x of ingredientiDiFila(piano).slice(0, 6))
    avvisi.push({ gravita: r.frequenzeTassative ? "info" : "attenzione", testo: `«${x.alimento}» c'è in ${x.giorni.length} giorni di fila (${x.giorni.join(", ")}): cambia verdure e ingredienti da un giorno all'altro, al massimo 2 giorni consecutivi.` });
  // Gli alimenti scelti dall'utente (archivio e ingredienti in casa) devono davvero comparire, a rotazione.
  {
    const c = coperturaAlimenti(piano, [...(r.archivioAlimenti ?? []).map((x) => x.nome), ...r.ingredienti]);
    if (c.usati < c.richiesti)
      avvisi.push({ gravita: r.frequenzeTassative ? "info" : "attenzione", testo: `Nel piano compaiono solo ${c.usati} degli alimenti scelti dall'utente (ne servono almeno ${c.richiesti}). Mai usati: ${c.nonUsati.slice(0, 25).join(", ")}. Inseriscili nei pasti a rotazione, giorni diversi, al posto delle verdure e degli ingredienti ripetuti.` });
  }
  // Se l'utente ha scelto come distribuire le calorie, ogni pasto deve avvicinarsi alla sua quota.
  if (r.ripartoPasti) {
    const previste = kcalPerPasto(obiettivo.kcal, r.pastiPerGiorno, r.ripartoPasti);
    for (const tipo of r.pastiPerGiorno) {
      const valori = g.flatMap((d) => d.pasti.filter((p) => p.tipo === tipo).map((p) => p.kcal));
      if (!valori.length) continue;
      const m = valori.reduce((a, b) => a + b, 0) / valori.length;
      if (Math.abs(m - previste[tipo]) / previste[tipo] > 0.25)
        avvisi.push({ gravita: "attenzione", testo: `Pasto "${tipo}": in media ${Math.round(m)} kcal, previste circa ${previste[tipo]} (distribuzione scelta da te).` });
    }
  }
  const tot = (f: (p: Piano["giorni"][0]["pasti"][0]) => number) =>
    media(g.map((d) => d.pasti.reduce((s, p) => s + f(p), 0)));

  const kcal = tot((p) => p.kcal), pro = tot((p) => p.proteine);
  const car = tot((p) => p.carboidrati), gra = tot((p) => p.grassi);

  const sk = scarto(kcal, obiettivo.kcal);
  if (Math.abs(sk) > 0.1)
    avvisi.push({ gravita: "attenzione", testo: `Calorie medie ${Math.round(kcal)} contro un obiettivo di ${obiettivo.kcal} (${sk > 0 ? "+" : ""}${Math.round(sk * 100)}%).` });
  if (kcal < metabolismoBasale(r.profilo))
    avvisi.push({ gravita: "grave", testo: "Le calorie medie sono sotto il metabolismo basale: piano troppo restrittivo." });

  for (const [nome, v, o] of [["proteine", pro, obiettivo.proteineG], ["carboidrati", car, obiettivo.carboidratiG], ["grassi", gra, obiettivo.grassiG]] as const) {
    const s = scarto(v, o);
    if (Math.abs(s) > 0.2)
      avvisi.push({ gravita: "attenzione", testo: `Squilibrio di ${nome}: ${Math.round(v)} g al giorno contro ${o} g (${s > 0 ? "+" : ""}${Math.round(s * 100)}%).` });
  }
  if (limiteProteineG && pro > limiteProteineG)
    avvisi.push({ gravita: "grave", testo: `Proteine medie ${Math.round(pro)} g sopra il limite di ${limiteProteineG} g per la tua condizione.` });
  if (pro < 0.8 * r.profilo.pesoKg && !limiteProteineG)
    avvisi.push({ gravita: "attenzione", testo: "Proteine sotto 0,8 g per kg di peso." });

  // Qualità dei piatti: fonti proteiche sensate, nomi veritieri, dieta rispettata, calorie di ogni giorno.
  avvisi.push(...valutaQualita(piano, { alimentazione: r.alimentazione, kcalGiorno: obiettivo.kcal }));

  // Prodotti di stagione: frutta e verdura fresche fuori stagione.
  for (const x of fuoriStagione(piano, r).slice(0, 8))
    avvisi.push({ gravita: "attenzione", testo: `${x.dove}: ${x.prodotto} non è di stagione (${r.stagione}${r.zona ? `, ${NOME_ZONA[r.zona]}` : ""}): scegli un prodotto di stagione.` });

  // Frequenze richieste per alimento
  for (const f of r.frequenze) {
    const chiave = f.alimento.toLowerCase();
    const volte = g.filter((d) => giornoHa(d, chiave)).length;
    const atteso = Math.min(r.giorni, Math.round((f.volteSettimana * r.giorni) / 7));
    if (volte !== atteso)
      avvisi.push(r.frequenzeTassative
        // Obbligo: è un problema grave e fa correggere il piano. Altrimenti è solo un'informazione.
        ? { gravita: "grave", testo: `Obbligatorio non rispettato: "${f.alimento}" compare in ${volte} ${volte === 1 ? "giorno" : "giorni"}, richiesti esattamente ${atteso}.` }
        : { gravita: "info", testo: `"${f.alimento}" compare in ${volte} giorni, richiesti circa ${atteso}.` });
  }

  const tempoMax = Math.max(0, ...g.flatMap((d) => d.pasti.map((p) => p.minuti)));
  if (tempoMax > r.minutiPerPasto * 1.15)
    avvisi.push({ gravita: "info", testo: `Alcuni pasti richiedono ${tempoMax} minuti, oltre i ${r.minutiPerPasto} disponibili.` });

  if (r.budgetSettimanaleEuro) {
    const spesa = g.reduce((s, d) => s + d.pasti.reduce((a, p) => a + p.costoEuro, 0), 0);
    const budget = (r.budgetSettimanaleEuro * r.giorni) / 7;
    if (spesa > budget * 1.1)
      avvisi.push({ gravita: "attenzione", testo: `Costo stimato ${spesa.toFixed(0)} € sopra il budget di ${budget.toFixed(0)} €.` });
  }
  return avvisi;
}
