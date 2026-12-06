import type { Piano } from "../schema";
import type { Macro } from "../nutrition";
import type { VoceSpesa, RiepilogoCosto } from "../spesa";
import { descriviCosto } from "../spesa";
import type { Documento, Sezione } from "./modello";
import { FORMATI, type Formato } from "./modello";

export const NOTA_MEDICA = "Indicazioni generali, non sostituiscono il parere di medico o dietista.";

export type PersonaEsportata = {
  nome: string;
  piano: Piano;
  obiettivo?: Macro;
  costo?: RiepilogoCosto;
  avvisi?: { gravita: string; testo: string }[];
};

export type ListaEsportata = {
  /** Titolo dell'elenco degli ingredienti del piano, per esempio "Dal piano di Roberto". */
  titoloVoci: string;
  voci: VoceSpesa[];
  /** Prodotti aggiunti dall'utente, già descritti ("latte 1,5 l"). */
  prodotti: { testo: string; preso: boolean; di?: string }[];
  /** Riga con il costo stimato, se disponibile. */
  costo?: string;
};

export type Ambito = "piano" | "spesa" | "tutto";
export const AMBITI: { id: Ambito; nome: string }[] = [
  { id: "tutto", nome: "Piano e lista della spesa" },
  { id: "piano", nome: "Solo il piano" },
  { id: "spesa", nome: "Solo la lista della spesa" },
];

const kcal = (n: number) => `${Math.round(n)} kcal`;
const quant = (n: number) => Math.round(n * 10) / 10;

function sezionePiano(p: PersonaEsportata, titolo: string): Sezione {
  const blocchi: Sezione["blocchi"] = [];
  if (p.obiettivo) {
    blocchi.push({ tipo: "par", testo: `Obiettivo giornaliero: ${kcal(p.obiettivo.kcal)} · proteine ${p.obiettivo.proteineG} g · carboidrati ${p.obiettivo.carboidratiG} g · grassi ${p.obiettivo.grassiG} g` });
  }
  if (p.costo) blocchi.push({ tipo: "par", testo: descriviCosto(p.costo) });
  for (const g of p.piano.giorni) {
    blocchi.push({ tipo: "par", testo: g.nome, grassetto: true });
    const somma = (f: (x: Piano["giorni"][0]["pasti"][0]) => number) => g.pasti.reduce((a, x) => a + f(x), 0);
    // I piani non contengono ricette: la colonna delle note compare solo se l'utente ne ha scritte.
    const conNote = p.piano.giorni.some((gg) => gg.pasti.some((x) => (x.procedimento ?? "").trim() !== ""));
    blocchi.push({
      tipo: "tabella",
      intestazioni: ["Pasto", "Piatto", "Ingredienti", "kcal", "P (g)", "C (g)", "G (g)", "Min", "€", ...(conNote ? ["Note"] : [])],
      larghezze: conNote ? [1.3, 2.2, 3.6, 0.9, 0.8, 0.8, 0.8, 0.7, 0.9, 3] : [1.4, 3, 4.6, 1, 0.9, 0.9, 0.9, 0.8, 1],
      righe: [
        ...g.pasti.map((x) => [
          x.tipo + (x.manuale ? " (tuo)" : ""), x.nome, x.ingredienti.map((i) => `${i.nome} ${quant(i.grammi)} g`).join(", "),
          Math.round(x.kcal), quant(x.proteine), quant(x.carboidrati), quant(x.grassi), Math.round(x.minuti), Math.round(x.costoEuro * 100) / 100, ...(conNote ? [x.procedimento ?? ""] : []),
        ]),
        ["", "Totale del giorno", "", Math.round(somma((x) => x.kcal)), quant(somma((x) => x.proteine)), quant(somma((x) => x.carboidrati)), quant(somma((x) => x.grassi)), "", Math.round(somma((x) => x.costoEuro) * 100) / 100, ...(conNote ? [""] : [])],
      ],
    });
  }
  const avvisi = (p.avvisi ?? []).filter((a) => a.testo);
  if (avvisi.length) blocchi.push({ tipo: "par", testo: "Avvisi del controllo", grassetto: true }, { tipo: "elenco", voci: avvisi.map((a) => a.testo) });
  return { titolo, blocchi };
}

function sezioneSpesa(l: ListaEsportata): Sezione {
  const blocchi: Sezione["blocchi"] = [];
  if (l.costo) blocchi.push({ tipo: "par", testo: l.costo });
  if (l.voci.length) {
    blocchi.push({ tipo: "par", testo: l.titoloVoci, grassetto: true }, {
      tipo: "tabella", intestazioni: ["Ingrediente", "Quantità (g)", "Note"], larghezze: [4, 1.5, 2],
      righe: l.voci.map((v) => [v.nome, Math.round(v.grammi), v.giaDisponibile ? "già in casa" : "da comprare"]),
    });
  }
  const famiglia = l.prodotti.some((p) => p.di);
  if (l.prodotti.length) {
    blocchi.push({ tipo: "par", testo: "Prodotti aggiunti", grassetto: true }, {
      tipo: "tabella", intestazioni: famiglia ? ["Prodotto", "Aggiunto da", "Preso"] : ["Prodotto", "Preso"], larghezze: famiglia ? [4, 2, 1] : [5, 1],
      righe: l.prodotti.map((p) => (famiglia ? [p.testo, p.di ?? "", p.preso ? "sì" : "no"] : [p.testo, p.preso ? "sì" : "no"])),
    });
  }
  if (!l.voci.length && !l.prodotti.length) blocchi.push({ tipo: "par", testo: "La lista è vuota." });
  return { titolo: "Lista della spesa", blocchi };
}

const ORDINE_PASTI = ["colazione", "spuntino", "pranzo", "merenda", "cena"];
const postoPasto = (t: string): number => { const i = ORDINE_PASTI.indexOf(t.toLowerCase()); return i < 0 ? ORDINE_PASTI.length : i; };

/** Un solo foglio ridotto: giorno, pasto, nome, piatto, ingredienti e quantità.
 *  Righe in ordine di giorno, poi di pasto; per ogni pasto tutte le persone una dopo l'altra. */
function sezioneRidotta(persone: PersonaEsportata[]): Sezione {
  const giorni: string[] = [];
  persone.forEach((p) => p.piano.giorni.forEach((g) => { if (!giorni.includes(g.nome)) giorni.push(g.nome); }));
  const righe: string[][] = [];
  for (const gn of giorni) {
    const voci: { pasto: string; pos: number; ordine: number; riga: string[] }[] = [];
    let ordine = 0;
    persone.forEach((p, ip) => {
      const g = p.piano.giorni.find((x) => x.nome === gn);
      (g?.pasti ?? []).forEach((x) => {
        voci.push({ pasto: x.tipo, pos: postoPasto(x.tipo), ordine: ip * 1000 + ordine++, riga: [gn.toLowerCase(), x.tipo.toLowerCase(), p.nome.toLowerCase(), x.nome.toLowerCase(), x.ingredienti.map((i) => `${i.nome.toLowerCase()} ${quant(i.grammi)} gr`).join(" ")] });
      });
    });
    voci.sort((a, b) => a.pos - b.pos || (a.pos === ORDINE_PASTI.length ? a.pasto.localeCompare(b.pasto) : 0) || a.ordine - b.ordine);
    voci.forEach((v) => righe.push(v.riga));
  }
  return {
    titolo: "Piano della famiglia",
    blocchi: [{ tipo: "tabella", intestazioni: ["Giorno", "Pasto", "Nome", "Piatto", "Ingredienti e quantità"], larghezze: [1.2, 1.2, 1.2, 3, 5], righe }],
  };
}

export function costruisciDocumento(o: {
  nomeApp: string; data: Date; ambito: Ambito; persone: PersonaEsportata[]; lista?: ListaEsportata; famiglia?: boolean;
  /** Per più persone: un unico foglio ridotto al posto di un foglio per persona. */
  ridotto?: boolean;
}): Documento {
  const sezioni: Sezione[] = [];
  const conPiano = o.ambito !== "spesa";
  const conSpesa = o.ambito !== "piano" && !!o.lista;
  if (conPiano && o.ridotto && o.persone.length > 1) sezioni.push(sezioneRidotta(o.persone));
  else if (conPiano) o.persone.forEach((p) => sezioni.push(sezionePiano(p, o.persone.length > 1 || o.famiglia ? `Piano di ${p.nome}` : "Piano alimentare")));
  if (conSpesa && o.lista) sezioni.push(sezioneSpesa(o.lista));
  sezioni.push({ titolo: "Note", blocchi: [{ tipo: "par", testo: NOTA_MEDICA }] });
  const nomi = o.persone.map((p) => p.nome).join(", ");
  const argomento = o.ambito === "piano" ? "Piano alimentare" : o.ambito === "spesa" ? "Lista della spesa" : "Piano alimentare e lista della spesa";
  return {
    titolo: `${o.nomeApp}: ${argomento}`,
    sottotitolo: `${nomi ? `${nomi} · ` : ""}creato il ${o.data.toLocaleDateString("it-IT", { day: "2-digit", month: "2-digit", year: "numeric" })}`,
    orizzontale: conPiano,
    sezioni,
  };
}

const senzaAccenti = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "");
export const slug = (t: string) => senzaAccenti(t).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "file";

/** Nome del file: "mangiamo-piano-roberto-2026-11-29.pdf". */
export function nomeFile(o: { nomeApp: string; ambito: Ambito; persone: string[]; data: Date; formato: Formato }): string {
  const iso = `${o.data.getFullYear()}-${String(o.data.getMonth() + 1).padStart(2, "0")}-${String(o.data.getDate()).padStart(2, "0")}`;
  const cosa = o.ambito === "piano" ? "piano" : o.ambito === "spesa" ? "spesa" : "piano-e-spesa";
  const chi = o.persone.length === 1 ? slug(o.persone[0]) : o.persone.length > 1 ? "famiglia" : "";
  return [slug(o.nomeApp), cosa, chi, iso].filter(Boolean).join("-") + "." + o.formato;
}

export const èFormato = (x: string): x is Formato => (FORMATI as readonly string[]).includes(x);
