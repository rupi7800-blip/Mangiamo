/**
 * Da dove l'app prende i pasti, in ordine di preferenza:
 *  - «miei»: i dati dell'utente (file caricati, vecchi piani, archivio alimenti, pasti fissi, ingredienti in casa); poi il web; poi l'IA.
 *  - «web»: le ricette dei database gratuiti del web; poi i dati dell'utente; poi l'IA.
 *  - «ia»: l'IA (è il comportamento di sempre), che però tiene conto dei dati dell'utente.
 * Chi compone e calcola le porzioni è sempre l'IA con la chiave dell'utente: la priorità decide con cosa lavora e quando ricorre al resto.
 */
export const PRIORITA = ["miei", "web", "ia"] as const;
export type Priorita = (typeof PRIORITA)[number];
export const èPriorita = (x: unknown): x is Priorita => (PRIORITA as readonly string[]).includes(x as string);
export const PRIORITA_INIZIALE: Priorita = "ia";

export const NOMI_PRIORITA: Record<Priorita, { nome: string; ordine: string; spiega: string }> = {
  miei: { nome: "I miei dati", ordine: "I miei dati → web → IA", spiega: "I pasti nascono dai tuoi file, dai vecchi piani, dalla lista degli alimenti e dai pasti fissi. Solo se non bastano per pasti vari e completi si ricorre alle ricette del web e, per ultima, all'IA." },
  web: { nome: "Database del web", ordine: "Web → i miei dati → IA", spiega: "I pasti partono dalle ricette dei siti gratuiti (TheMealDB), poi si usano i tuoi dati e, per completare, l'IA." },
  ia: { nome: "IA", ordine: "IA → i miei dati → web", spiega: "I pasti li inventa l'IA, tenendo conto dei tuoi file e dei tuoi dati." },
};

/** Quota minima dei pasti che deve riprendere i piatti dei file dell'utente. */
export const quotaDaFile = (p: Priorita): number => (p === "miei" ? 0.8 : p === "ia" ? 1 / 3 : 0.25);
/** Numero minimo di pasti dai file: la quota, ma mai più dei piatti diversi che l'utente ha (un piatto non si ripete). */
export const minimoDaFile = (pasti: number, piattiDiversi: number, p: Priorita): number => Math.min(Math.ceil(pasti * quotaDaFile(p)), piattiDiversi);

/** I dati dell'utente bastano a coprire tutti i pasti? Se no, il web serve (con «miei») per completare. */
export const servonoSpuntiWeb = (p: Priorita, pasti: number, piattiDeiFile: number, alimentiArchivio: number): boolean =>
  p === "web" || (p === "miei" && (piattiDeiFile < pasti || alimentiArchivio < 15));

/** Testo per l'IA con l'ordine delle fonti. */
export function regolaPriorita(p: Priorita, o: { ideeWeb?: string[]; haDati: boolean }): string {
  const web = o.ideeWeb?.length
    ? `\nRICETTE DAL WEB (database gratuiti, in inglese: adattale agli alimenti consentiti e scrivi i piatti in italiano): ${o.ideeWeb.join("; ")}.`
    : "";
  if (p === "miei")
    return "PRIORITÀ DELLE FONTI (condizione importante): 1) dati dell'utente, 2) ricette dal web, 3) tua invenzione. Costruisci i pasti PRIMA di tutto con i dati dell'utente: i piatti dei suoi file e dei suoi vecchi piani (nel pasto giusto, mai lo stesso piatto due volte), i pasti fissi, gli alimenti del suo archivio e gli ingredienti che ha in casa. " +
      "Per i pasti non coperti dai suoi piatti combina SOLO alimenti del suo archivio in piatti completi (una fonte proteica, un carboidrato, una verdura nei pasti principali). Ricorri alle ricette dal web, e per ultima alla tua invenzione, soltanto per i pasti che i suoi dati non permettono di rendere vari e completi." +
      (o.haDati ? "" : " (L'utente non ha ancora caricato dati: in questo caso usa le ricette dal web e poi la tua invenzione.)") + web;
  if (p === "web")
    return "PRIORITÀ DELLE FONTI (condizione importante): 1) ricette dal web, 2) dati dell'utente, 3) tua invenzione. Parti dalle ricette del web elencate (adattate alle regole obbligatorie), poi usa i piatti e gli alimenti dei file dell'utente; inventa tu solo i pasti rimasti scoperti." + web;
  return "";
}

const norm = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const NEUTRI = new Set(["olio", "sale", "pepe", "acqua", "spezie", "aglio", "cipolla", "limone", "aceto", "erbe", "aromi", "basilico", "prezzemolo", "rosmarino"]);
const combacia = (x: string, y: string) => !!x && !!y && (x === y || (x.length >= 3 && y.length >= 3 && (x.includes(y) || y.includes(x))));

/**
 * Da dove vengono i pasti di un piano: dai file dell'utente (`daFile`: elenco di «Giorno pasto»), da alimenti del suo archivio o dei suoi ingredienti,
 * oppure completati con altro (web o IA).
 */
export function fontiPasti(
  piano: { giorni: { nome: string; pasti: { tipo: string; manuale?: boolean; ingredienti: { nome: string }[] }[] }[] },
  daFile: string[], conosciuti: string[],
): { totale: number; file: number; archivio: number; altro: number } {
  const noti = conosciuti.map(norm).filter(Boolean);
  let totale = 0, file = 0, archivio = 0;
  for (const g of piano.giorni) for (const p of g.pasti) {
    if (p.manuale) continue;
    totale++;
    if (daFile.includes(`${g.nome} ${p.tipo}`)) { file++; continue; }
    const princ = p.ingredienti.map((i) => norm(i.nome)).filter((n) => n && !NEUTRI.has(n.split(" ")[0]));
    if (princ.length && noti.length && princ.every((x) => noti.some((y) => combacia(x, y)))) archivio++;
  }
  return { totale, file, archivio, altro: totale - file - archivio };
}
