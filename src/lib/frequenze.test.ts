import { describe, expect, it } from "vitest";
import { costruisciCorpo, DATI_INIZIALI, nuovoMembro, leggiFamiglia } from "./famiglia";
import { GIORNI_SETTIMANA, richiestaSchema } from "./schema";
import { costruisciRichiesta, giorniAttesi, gerarchiaObblighi, ELENCO_LEGUMI } from "./ia";
import { analizzaPiano } from "./bilancio";

const profilo = { sesso: "uomo", eta: 40, pesoKg: 80, altezzaCm: 180, attivita: "moderata", obiettivo: "mantenere" } as const;
const obiettivo = { kcal: 2760, proteineG: 120, carboidratiG: 300, grassiG: 120 };
const richiesta = (extra: object = {}) => richiestaSchema.parse({ profilo, alimentazione: "mediterranea", frequenze: [{ alimento: "pesce", volteSettimana: 3 }], ...extra });
/** Piano di `giorni` giorni in cui il pesce compare nei primi `conPesce` giorni. */
const piano = (giorni: number, conPesce: number) => ({
  giorni: GIORNI_SETTIMANA.slice(0, giorni).map((nome, i) => ({
    nome, pasti: ["colazione", "pranzo", "cena"].map((tipo) => ({
      tipo, nome: "x", ingredienti: tipo === "cena" && i < conPesce ? [{ nome: "branzino", grammi: 200, categoria: "pesce" }] : [{ nome: tipo === "pranzo" ? "riso" : tipo === "cena" ? "mela" : "avena", grammi: 80 }],
      kcal: 920, proteine: 40, carboidrati: 100, grassi: 40, minuti: 20, costoEuro: 3, procedimento: "",
    })),
  })),
});
const sulleFrequenze = (a: { testo: string }[]) => a.filter((x) => /pesce/.test(x.testo));

describe("frequenze tassative", () => {
  it("il modulo manda l'obbligo solo se la casella è spuntata e ci sono frequenze", () => {
    const d = { ...DATI_INIZIALI, frequenze: "pesce:3, legumi:4" };
    expect(costruisciCorpo(d).frequenzeTassative).toBeUndefined();
    expect(costruisciCorpo({ ...d, frequenzeTassative: false }).frequenzeTassative).toBeUndefined();
    expect(costruisciCorpo({ ...d, frequenzeTassative: true }).frequenzeTassative).toBe(true);
    expect(costruisciCorpo({ ...DATI_INIZIALI, frequenze: "", frequenzeTassative: true }).frequenzeTassative).toBeUndefined(); // niente da rispettare
    expect(richiestaSchema.safeParse(costruisciCorpo({ ...d, frequenzeTassative: true })).success).toBe(true);
  });
  it("«pesce:0» significa mai: lo zero non viene scambiato per 1", () => {
    const corpo = (frequenze: string) => costruisciCorpo({ ...DATI_INIZIALI, frequenze }).frequenze;
    expect(corpo("pesce:0")).toEqual([{ alimento: "pesce", volteSettimana: 0 }]);
    expect(corpo("pesce:0, legumi:4")).toEqual([{ alimento: "pesce", volteSettimana: 0 }, { alimento: "legumi", volteSettimana: 4 }]);
    expect(corpo("pesce")).toEqual([{ alimento: "pesce", volteSettimana: 1 }]);       // senza numero: una volta
    expect(corpo("pesce:")).toEqual([{ alimento: "pesce", volteSettimana: 1 }]);
    expect(corpo("pesce:abc")).toEqual([{ alimento: "pesce", volteSettimana: 1 }]);
    expect(corpo("pesce:-2")).toEqual([{ alimento: "pesce", volteSettimana: 1 }]);
    expect(corpo("pesce:2.6")).toEqual([{ alimento: "pesce", volteSettimana: 3 }]);
    expect(corpo("pesce:99")).toEqual([{ alimento: "pesce", volteSettimana: 21 }]);    // il massimo ammesso: niente errore inutile
    expect(richiestaSchema.safeParse(costruisciCorpo({ ...DATI_INIZIALI, frequenze: "pesce:0, uova:99" })).success).toBe(true);
  });
  it("di partenza non è spuntata, e non si condivide tra persone", () => {
    expect(DATI_INIZIALI.frequenzeTassative).toBe(false);
    const a = nuovoMembro("Anna"), b = nuovoMembro("Luca");
    a.dati.frequenzeTassative = true;
    expect(b.dati.frequenzeTassative).toBe(false);
  });
  it("i dati salvati prima di questa funzione restano validi (non tassativo)", () => {
    const vecchio = { ...nuovoMembro("Luca") } as { dati: Record<string, unknown> };
    delete vecchio.dati.frequenzeTassative;
    const l = leggiFamiglia(JSON.stringify({ membri: [vecchio], attivo: "x" }))!;
    expect(l.membri[0].dati.frequenzeTassative).toBe(false);
  });

  it("giorni attesi: proporzionali ai giorni del piano e mai più dei giorni", () => {
    expect(giorniAttesi(3, 7)).toBe(3);
    expect(giorniAttesi(3, 3)).toBe(1);
    expect(giorniAttesi(0, 7)).toBe(0);
    expect(giorniAttesi(10, 7)).toBe(7);     // non si possono chiedere più giorni di quelli del piano
    expect(giorniAttesi(21, 2)).toBe(2);
  });

  it("la richiesta all'IA dice che è obbligatorio, con il numero esatto", () => {
    const t = costruisciRichiesta(richiesta({ frequenzeTassative: true }), obiettivo);
    expect(t).toContain('OBBLIGATORIO: "pesce" deve comparire in esattamente 3 giorni su 7 del piano, né di più né di meno');
    expect(t).toContain("non negoziabile");
    const tre = costruisciRichiesta(richiesta({ frequenzeTassative: true, giorni: 3 }), obiettivo);
    expect(tre).toContain("esattamente 1 giorno su 3");
    const mai = costruisciRichiesta(richiesta({ frequenzeTassative: true, frequenze: [{ alimento: "glutine", volteSettimana: 0 }] }), obiettivo);
    expect(mai).toContain('OBBLIGATORIO: "glutine" NON deve comparire mai nel piano');
  });
  it("senza obbligo la richiesta resta quella di prima", () => {
    const t = costruisciRichiesta(richiesta(), obiettivo);
    expect(t).toContain('"pesce" deve comparire in 3 giorni a settimana.');
    expect(t).not.toContain("OBBLIGATORIO");
  });

  it("senza obbligo, una frequenza non rispettata è solo un'informazione", () => {
    const a = sulleFrequenze(analizzaPiano(piano(7, 5), richiesta(), obiettivo));
    expect(a).toEqual([{ gravita: "info", testo: '"pesce" compare in 5 giorni, richiesti circa 3.' }]);
  });
  it("con l'obbligo, una frequenza non rispettata è un problema grave (così il piano viene corretto)", () => {
    const a = sulleFrequenze(analizzaPiano(piano(7, 5), richiesta({ frequenzeTassative: true }), obiettivo));
    expect(a).toEqual([{ gravita: "grave", testo: 'Obbligatorio non rispettato: "pesce" compare in 5 giorni, richiesti esattamente 3.' }]);
    const meno = sulleFrequenze(analizzaPiano(piano(7, 1), richiesta({ frequenzeTassative: true }), obiettivo));
    expect(meno[0].testo).toBe('Obbligatorio non rispettato: "pesce" compare in 1 giorno, richiesti esattamente 3.');
  });
  it("con l'obbligo rispettato non c'è nessun avviso sulla frequenza", () => {
    expect(sulleFrequenze(analizzaPiano(piano(7, 3), richiesta({ frequenzeTassative: true }), obiettivo))).toEqual([]);
    expect(sulleFrequenze(analizzaPiano(piano(3, 1), richiesta({ frequenzeTassative: true, giorni: 3 }), obiettivo))).toEqual([]);
  });
  it("«mai» obbligatorio: basta una comparsa per essere grave", () => {
    const r = richiesta({ frequenzeTassative: true, frequenze: [{ alimento: "pesce", volteSettimana: 0 }] });
    expect(sulleFrequenze(analizzaPiano(piano(7, 0), r, obiettivo))).toEqual([]);
    expect(sulleFrequenze(analizzaPiano(piano(7, 1), r, obiettivo))[0]).toMatchObject({ gravita: "grave", testo: 'Obbligatorio non rispettato: "pesce" compare in 1 giorno, richiesti esattamente 0.' });
  });
  it("una richiesta impossibile (più volte dei giorni) non fa fallire per sempre: l'atteso è il massimo dei giorni", () => {
    const r = richiesta({ frequenzeTassative: true, frequenze: [{ alimento: "pesce", volteSettimana: 10 }] });
    expect(sulleFrequenze(analizzaPiano(piano(7, 7), r, obiettivo))).toEqual([]);
  });
  it("l'obbligo vale per ogni frequenza elencata", () => {
    const r = richiesta({ frequenzeTassative: true, frequenze: [{ alimento: "pesce", volteSettimana: 3 }, { alimento: "riso", volteSettimana: 7 }] });
    const a = analizzaPiano(piano(7, 3), r, obiettivo).filter((x) => x.testo.startsWith("Obbligatorio"));
    expect(a).toEqual([]); // riso compare tutti i giorni, pesce in 3: tutto rispettato
    const b = analizzaPiano(piano(7, 3), richiesta({ frequenzeTassative: true, frequenze: [{ alimento: "pesce", volteSettimana: 3 }, { alimento: "legumi", volteSettimana: 2 }] }), obiettivo).filter((x) => x.testo.startsWith("Obbligatorio"));
    expect(b.map((x) => x.testo)).toEqual(['Obbligatorio non rispettato: "legumi" compare in 0 giorni, richiesti esattamente 2.']);
  });
});

describe("gerarchia degli obblighi nel prompt", () => {
  const base = { alimentazione: "mediterranea", patologie: [], esigenze: "", ingredienti: [], giorni: 7, pastiPerGiorno: ["colazione", "pranzo", "cena"], minutiPerPasto: 30, profilo: { sesso: "uomo", eta: 40, pesoKg: 75, altezzaCm: 175, attivita: "moderata", obiettivo: "mantenere" } } as unknown as Parameters<typeof gerarchiaObblighi>[0];
  it("se gli alimenti non bastano per i pasti principali, il resto lo inventa l'IA; colazione resta libera", () => {
    const t = gerarchiaObblighi({ ...base, frequenze: [{ alimento: "uova", volteSettimana: 3 }, { alimento: "pollo", volteSettimana: 5 }] });
    expect(t).toContain("8 e i pasti principali 14");
    expect(t).toContain("restanti 6 pasti principali li inventi tu");
    expect(t).toContain("Colazione, spuntino e merenda NON devono contenere alimenti obbligatori");
    expect(t).toContain("pranzo e cena sono i pasti principali, poi viene la colazione, per ultimi spuntino e merenda");
  });
  it("se bastano giusto, occupano tutti i pasti principali; se avanzano, vanno a colazione, spuntino, merenda", () => {
    expect(gerarchiaObblighi({ ...base, frequenze: [{ alimento: "uova", volteSettimana: 7 }, { alimento: "pollo", volteSettimana: 7 }] })).toContain("occupano tutti i pasti principali");
    const tanti = gerarchiaObblighi({ ...base, frequenze: ["a", "b", "c"].map((a) => ({ alimento: a, volteSettimana: 7 })) });
    expect(tanti).toContain("le 7 presenze in più vanno prima a colazione, poi nello spuntino, per ultima nella merenda");
  });
  it("nessun obbligo (solo «mai»): niente gerarchia", () => {
    expect(gerarchiaObblighi({ ...base, frequenze: [{ alimento: "glutine", volteSettimana: 0 }] })).toBe("");
  });
});

describe("prompt: pasti sempre diversi e legumi", () => {
  it("regola «mai lo stesso pasto nella settimana» nelle istruzioni e elenco dei legumi quando servono", () => {
    const base = { profilo, alimentazione: "mediterranea" } as const;
    const con = costruisciRichiesta(richiestaSchema.parse({ ...base, frequenze: [{ alimento: "legumi", volteSettimana: 4 }], frequenzeTassative: true }), obiettivo);
    expect(con).toContain(ELENCO_LEGUMI);
    expect(ELENCO_LEGUMI).toContain("ceci neri");
    expect(ELENCO_LEGUMI).toContain("cicerchie");
    const senza = costruisciRichiesta(richiestaSchema.parse({ ...base, frequenze: [{ alimento: "pesce", volteSettimana: 3 }], frequenzeTassative: true }), obiettivo);
    expect(senza).not.toContain(ELENCO_LEGUMI);
  });
});
