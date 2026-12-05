import { beforeEach, describe, expect, it, vi } from "vitest";

const crea = vi.hoisted(() => vi.fn());
vi.mock("@anthropic-ai/sdk", () => ({
  default: class { static AuthenticationError = class extends Error {}; messages = { create: crea }; },
}));

import { azzeraLimiti } from "@/lib/protezione";
import { POST } from "@/app/api/piano/route";
import { POST as ESTRAI } from "@/app/api/estrai/route";
import { POST as SOSTITUISCI } from "@/app/api/sostituisci/route";

const pasto = (tipo: string) => ({ tipo, nome: "Piatto", ingredienti: [{ nome: tipo === "pranzo" ? "riso" : tipo === "cena" ? "mela" : "avena", grammi: 80 }], kcal: 920, proteine: 40, carboidrati: 100, grassi: 40, minuti: 20, costoEuro: 3, procedimento: "Cuoci." });
const GIORNI = ["Lunedì", "Martedì", "Mercoledì", "Giovedì", "Venerdì", "Sabato", "Domenica"];
const piano = { giorni: GIORNI.map((nome) => ({ nome, pasti: [pasto("colazione"), pasto("pranzo"), pasto("cena")] })) };
const ok = (testo: string) => ({ content: [{ type: "text", text: testo }], stop_reason: "end_turn", usage: { input_tokens: 1000, output_tokens: 200 } });
const profilo = { sesso: "uomo", eta: 40, pesoKg: 80, altezzaCm: 180, attivita: "moderata", obiettivo: "mantenere" };
const chiama = (corpo: object, chiave = "sk-x", modelli?: object) => POST(new Request("http://x/api/piano", { method: "POST", headers: { "content-type": "application/json", "x-chiave-ia": chiave, ...(modelli ? { "x-modelli": JSON.stringify(modelli) } : {}) }, body: JSON.stringify(corpo) }));
const modelliUsati = () => crea.mock.calls.map((c) => c[0].model as string);

beforeEach(() => {
  azzeraLimiti();
  crea.mockReset();
  crea.mockImplementation(async (o: { model: string }) =>
    ok(o.model === "claude-opus-5-5" ? '{"problemi":["Sale elevato nel pranzo"]}' : JSON.stringify(piano)));
});

describe("API piano", () => {
  const base = { profilo, alimentazione: "mediterranea", kcalManuali: 2760 };

  it("caso semplice: mai Opus", async () => {
    const res = await chiama({ ...base, patologie: ["diabete"] });
    expect(res.status).toBe(200);
    expect(modelliUsati()).not.toContain("claude-opus-5-5");
    expect(modelliUsati().every((m) => m === "claude-sonnet-5-5")).toBe(true);
  });

  it("caso complesso: una revisione Opus, con le note tra gli avvisi e i token sommati", async () => {
    const res = await chiama({ ...base, patologie: ["diabete", "ipertensione"] });
    const dati = await res.json();
    expect(modelliUsati().filter((m) => m === "claude-opus-5-5")).toHaveLength(1);
    expect(dati.avvisi.some((a: { testo: string }) => a.testo === "Revisione: Sale elevato nel pranzo")).toBe(true);
    expect(dati.consumo).toEqual({ input: 1000 * crea.mock.calls.length, output: 200 * crea.mock.calls.length });
    expect(dati.modelli.revisione).toBe("claude-opus-5-5");
  });

  it("se la revisione fallisce, il piano resta e l'utente è avvisato", async () => {
    crea.mockImplementation(async (o: { model: string }) => {
      if (o.model === "claude-opus-5-5") throw new Error("rete");
      return ok(JSON.stringify(piano));
    });
    const res = await chiama({ ...base, patologie: ["insufficienza-renale"] });
    const dati = await res.json();
    expect(res.status).toBe(200);
    expect(dati.avvisi.some((a: { testo: string }) => a.testo.includes("revisione finale non è stata possibile"))).toBe(true);
    expect(dati.modelli.revisione).toBeUndefined();
  });

  it("al massimo 3 chiamate di piano, anche se gli squilibri restano", async () => {
    await chiama({ ...base, kcalManuali: 5000, patologie: [] }); // il piano mock è lontano dall'obiettivo
    expect(crea.mock.calls).toHaveLength(3);
    expect(modelliUsati().every((m) => m === "claude-sonnet-5-5")).toBe(true);
  });

  it("se una correzione viene troncata, si tiene il piano precedente e si contano i token", async () => {
    let n = 0;
    crea.mockImplementation(async () => (++n === 1 ? ok(JSON.stringify(piano)) : { ...ok("{"), stop_reason: "max_tokens" }));
    const res = await chiama({ ...base, kcalManuali: 5000, patologie: [] });
    const dati = await res.json();
    expect(res.status).toBe(200);
    expect(dati.piano.giorni).toHaveLength(7);
    expect(dati.avvisi.some((a: { testo: string }) => a.testo.includes("Non è stato possibile correggere"))).toBe(true);
    expect(dati.consumo).toEqual({ input: 2000, output: 400 });
    expect(crea).toHaveBeenCalledTimes(2);
  });

  it("con 3 giorni richiesti, il piano di 3 giorni va bene e non serve correggerlo per i giorni", async () => {
    const tre = { giorni: piano.giorni.slice(0, 3) };
    crea.mockImplementation(async () => ok(JSON.stringify(tre)));
    const res = await chiama({ ...base, giorni: 3, patologie: [] });
    const dati = await res.json();
    expect(res.status).toBe(200);
    expect(dati.piano.giorni).toHaveLength(3);
    expect(dati.avvisi.some((a: { testo: string }) => a.testo.includes("giorni invece di"))).toBe(false);
    expect(crea.mock.calls[0][0].messages[0].content).toContain("3 giorni (Lunedì, Martedì, Mercoledì)");
  });

  it("se l'IA restituisce un numero di giorni sbagliato, chiede una correzione", async () => {
    let n = 0;
    crea.mockImplementation(async () => ok(JSON.stringify(++n === 1 ? { giorni: piano.giorni.slice(0, 3) } : piano)));
    const res = await chiama({ ...base, giorni: 7, patologie: [] });
    const dati = await res.json();
    expect(res.status).toBe(200);
    expect(crea.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(crea.mock.calls[1][0].messages[0].content).toContain("3 giorni invece di 7");
    expect(dati.piano.giorni).toHaveLength(7);
    expect(dati.avvisi.some((a: { testo: string }) => a.testo.includes("giorni invece di"))).toBe(false);
  });

  it("rifiuta un numero di giorni fuori da 1-7 senza chiamare l'IA", async () => {
    for (const giorni of [0, 8, 2.5]) expect((await chiama({ ...base, giorni, patologie: [] })).status).toBe(400);
    expect(crea).not.toHaveBeenCalled();
  });

  // Piano senza squilibri (così nessuna ripetizione dell'IA dipende da altro): 919 kcal a pasto, macro in linea con l'obiettivo.
  // Gruppi diversi nello stesso giorno (regola «mai due volte carne, pesce, riso, pasta, formaggio, legumi»): colazione con yogurt, pranzo con pollo e riso, cena con pesce o legumi.
  // `k` rende diverso ogni pasto della settimana (regola «mai lo stesso pasto»): nome e un contorno cambiano con il giorno.
  const pastoBil = (tipo: string, pesce: boolean, k = 0) => {
    const base = {
      ...pasto(tipo), proteine: 41, carboidrati: 115, grassi: 33, kcal: 919, minuti: 20,
      ...(tipo === "colazione"
        ? { nome: "Yogurt greco con avena", ingredienti: [{ nome: "yogurt greco", grammi: 150, categoria: "latticini" }, { nome: "avena", grammi: 40, categoria: "cereali" }] }
        : tipo === "pranzo"
          ? { nome: "Pollo con riso e zucchine", ingredienti: [{ nome: "pollo", grammi: 150, categoria: "carne" }, { nome: "riso", grammi: 80, categoria: "cereali" }, { nome: "zucchine", grammi: 200, categoria: "verdura" }] }
          : pesce
            ? { nome: "Branzino con patate e fagiolini", ingredienti: [{ nome: "branzino", grammi: 150, categoria: "pesce" }, { nome: "patate", grammi: 250, categoria: "tuberi" }, { nome: "fagiolini", grammi: 200, categoria: "verdura" }] }
            : { nome: "Ceci con farro e spinaci", ingredienti: [{ nome: "ceci", grammi: 150, categoria: "legumi" }, { nome: "farro", grammi: 80, categoria: "cereali" }, { nome: "spinaci", grammi: 200, categoria: "verdura" }] }),
    };
    return { ...base, nome: `${base.nome} v${k}`, ingredienti: [...base.ingredienti, { nome: `contorno${k}`, grammi: 10, categoria: "verdura" }] };
  };
  const bilanciato = (giorniConPesce: number[]) => ({
    giorni: GIORNI.map((nome, i) => ({ nome, pasti: ["colazione", "pranzo", "cena"].map((tipo) => (tipo === "cena" ? pastoBil(tipo, giorniConPesce.includes(i), i) : { ...pastoBil(tipo, false, i), nome: `${tipo} ${nome}` })) })),
  });
  const conObbligo = { ...base, patologie: [], frequenze: [{ alimento: "pesce", volteSettimana: 3 }], frequenzeTassative: true };
  const giorniPesce = (piano: { giorni: { pasti: { ingredienti: { categoria?: string }[] }[] }[] }) => piano.giorni.flatMap((g, i) => (g.pasti.some((p) => p.ingredienti.some((x) => x.categoria === "pesce")) ? [i] : []));
  const richiestaGiorno = (testo: string) => testo.includes("COMPITO ATTUALE: rifai SOLO il giorno");
  /** Finto servizio: il piano intero lo dà `intero`; quando chiedono un solo giorno, risponde con un giorno che rispetta i vincoli della richiesta. */
  const servizio = (intero: unknown, giornoErrato = false) => crea.mockImplementation(async (o: { messages: { content: string }[] }) => {
    const testo = o.messages[0].content;
    if (!richiestaGiorno(testo)) return ok(JSON.stringify(intero));
    const nome = testo.match(/rifai SOLO il giorno (\S+),/)![1];
    const conPesce = /DEVONO comparire[^.]*pesce/.test(testo);
    const g = { nome, pasti: ["colazione", "pranzo", "cena"].map((tipo) => (tipo === "cena" ? pastoBil(tipo, conPesce && !giornoErrato, 10 + GIORNI.indexOf(nome)) : { ...pastoBil(tipo, false, 10 + GIORNI.indexOf(nome)), nome: `${tipo} nuovo ${nome}` })) };
    return ok(JSON.stringify(g));
  });
  const prompts = () => crea.mock.calls.map((c) => c[0].messages[0].content as string);

  it("frequenze tassative: se l'IA le viola, il sistema riorganizza i piatti già scelti, senza chiamare di nuovo l'IA", async () => {
    servizio(bilanciato([0, 1, 2, 3, 4, 5])); // pesce in 6 giorni, ne servono 3
    const res = await chiama(conObbligo);
    const dati = await res.json();
    expect(res.status).toBe(200);
    expect(crea).toHaveBeenCalledTimes(1);
    expect(prompts()[0]).toContain("GERARCHIA DEI PASTI");
    expect(prompts()[0]).toContain("in giorni ben distanziati scelti da te");
    expect(giorniPesce(dati.piano)).toHaveLength(3);
    expect(dati.avvisi.some((a: { gravita: string }) => a.gravita === "grave")).toBe(false);
    expect(dati.avvisi.find((a: { testo: string }) => a.testo.startsWith("Obbligo rispettato"))).toMatchObject({ gravita: "info", testo: expect.stringContaining("esattamente 3 giorni") });
    // nessun piatto alterato: ogni cena è quella con il pesce o quella con il pollo, intera
    for (const g of dati.piano.giorni) {
      const cena = g.pasti.find((p: { tipo: string }) => p.tipo === "cena");
      expect(/^(Branzino con patate e fagiolini|Ceci con farro e spinaci) v\d+$/.test(cena.nome)).toBe(true);
      expect(cena.ingredienti).toHaveLength(4); // 3 ingredienti del piatto + il contorno che lo rende diverso dagli altri giorni
    }
  });

  it("frequenze tassative: se nel piano dell'IA non c'è il piatto giusto, l'IA rifà solo i giorni che servono", async () => {
    servizio(bilanciato([]));                                                // l'IA non mette mai il pesce
    const res = await chiama(conObbligo);
    const dati = await res.json();
    expect(res.status).toBe(200);
    expect(crea).toHaveBeenCalledTimes(1 + 3);                               // il piano + i tre giorni da rifare (martedì, giovedì, sabato)
    const giorni = prompts().filter(richiestaGiorno).map((t) => t.match(/rifai SOLO il giorno (\S+),/)![1]);
    expect(giorni).toEqual(["Martedì", "Giovedì", "Sabato"]);
    for (const t of prompts().filter(richiestaGiorno)) {
      expect(t).toMatch(/DEVONO comparire, come ingrediente principale di un piatto adatto: pesce/);
      expect(t).toContain("Piatti già presenti negli altri giorni, non ripeterli");
      expect(t).toContain("Ogni piatto deve essere reale, sensato ed equilibrato");
    }
    expect(giorniPesce(dati.piano)).toEqual([1, 3, 5]);
    expect(dati.spesa.some((v: { nome: string }) => v.nome === "branzino")).toBe(true);
    for (const g of dati.piano.giorni) for (const p of g.pasti) expect(p.nome).not.toMatch(/\((con|senza) /); // mai piatti «adattati» con ingredienti aggiunti o tolti
    expect(dati.consumo.input).toBe(1000 * 4);                               // i token dei giorni rifatti sono contati
    expect(dati.avvisi.some((a: { gravita: string }) => a.gravita === "grave")).toBe(false);
  });

  it("frequenze tassative già rispettate dall'IA: il piano non viene toccato", async () => {
    const dalLIA = bilanciato([0, 2, 4]);
    servizio(dalLIA);
    const dati = await (await chiama(conObbligo)).json();
    expect(crea).toHaveBeenCalledTimes(1);
    expect(dati.piano).toEqual(dalLIA);
    expect(dati.avvisi.some((a: { testo: string }) => a.testo.startsWith("Obbligo"))).toBe(false);
  });

  it("senza l'obbligo il piano dell'IA resta com'è e la frequenza è solo un'informazione", async () => {
    const dalLIA = bilanciato([0, 1, 2, 3, 4, 5]);
    servizio(dalLIA);
    const dati = await (await chiama({ ...conObbligo, frequenzeTassative: undefined })).json();
    expect(dati.piano).toEqual(dalLIA);
    expect(dati.avvisi.find((a: { testo: string }) => a.testo.includes("pesce"))).toMatchObject({ gravita: "info" });
  });

  it("se l'IA non riesce a rifare un giorno come richiesto, ci riprova una volta, poi l'app non consegna un piano sbagliato", async () => {
    servizio(bilanciato([]), true);                                          // i giorni rifatti non hanno mai il pesce
    const res = await chiama(conObbligo);
    expect(res.status).toBe(422);
    const dati = await res.json();
    expect(dati.errore).toMatch(/Non sono riuscito a costruire un piano che rispetti tutte le frequenze obbligatorie con piatti sensati/);
    expect(crea).toHaveBeenCalledTimes(1 + 3 * 2);                           // 3 giorni, 2 tentativi ciascuno
    expect(prompts().filter((t) => t.includes("Il tentativo precedente aveva questi problemi")).length).toBe(3);  // il secondo tentativo dice cosa non andava
    expect(dati.consumo.input).toBe(1000 * 7);
  });

  it("un giorno rifatto con un piatto insensato (carne e pesce insieme) viene respinto e richiesto", async () => {
    let n = 0;
    crea.mockImplementation(async (o: { messages: { content: string }[] }) => {
      const testo = o.messages[0].content;
      if (!richiestaGiorno(testo)) return ok(JSON.stringify(bilanciato([])));
      const nome = testo.match(/rifai SOLO il giorno (\S+),/)![1];
      const cena = ++n % 2 === 1
        ? { ...pastoBil("cena", true, 20), nome: "Branzino e pollo con patate", ingredienti: [...pastoBil("cena", true, 20).ingredienti, { nome: "pollo", grammi: 100, categoria: "carne" }] }  // insensato
        : pastoBil("cena", true, 20 + GIORNI.indexOf(nome));
      return ok(JSON.stringify({ nome, pasti: [{ ...pastoBil("colazione", false, 20 + GIORNI.indexOf(nome)), nome: `c ${nome}` }, { ...pastoBil("pranzo", false, 20 + GIORNI.indexOf(nome)), nome: `p ${nome}` }, cena] }));
    });
    const dati = await (await chiama(conObbligo)).json();
    expect(giorniPesce(dati.piano)).toEqual([1, 3, 5]);
    for (const g of dati.piano.giorni) for (const p of g.pasti) expect(p.nome).not.toBe("Branzino e pollo con patate");
    expect(prompts().some((t) => t.includes("unisce carne e pesce") || t.includes("unisce pesce e carne"))).toBe(true);
  });

  it("obblighi in contraddizione: errore chiaro subito, senza spendere chiamate all'IA", async () => {
    servizio(bilanciato([0, 1]));
    const res = await chiama({ ...conObbligo, frequenze: [{ alimento: "pesce", volteSettimana: 3 }, { alimento: "pesce", volteSettimana: 0 }] });
    expect(res.status).toBe(422);
    expect((await res.json()).errore).toMatch(/in contraddizione/);
    expect(crea).toHaveBeenCalledTimes(1);                                   // solo il piano iniziale
  });

  it("gli altri problemi continuano a far ripetere l'IA, anche con l'obbligo", async () => {
    const sbilanciato = bilanciato([0, 1, 2, 3, 4, 5]);
    sbilanciato.giorni.forEach((g) => g.pasti.forEach((p) => { p.grassi = 60; p.kcal = 4 * 41 + 4 * 115 + 9 * 60; }));
    servizio(sbilanciato);
    const dati = await (await chiama(conObbligo)).json();
    expect(crea.mock.calls.length).toBeGreaterThan(1);
    expect(giorniPesce(dati.piano)).toHaveLength(3);                         // e comunque l'obbligo regge
  });

  it("senza l'obbligo, la frequenza non fa ripetere la richiesta all'IA", async () => {
    crea.mockImplementation(async () => ok(JSON.stringify(piano)));
    await chiama({ ...base, kcalManuali: 2760, patologie: [], frequenze: [{ alimento: "pesce", volteSettimana: 3 }] });
    for (const c of crea.mock.calls) expect(c[0].messages[0].content).not.toContain("OBBLIGATORIO");
  });

  it("la prima risposta troncata dà un errore chiaro", async () => {
    crea.mockResolvedValue({ ...ok("{"), stop_reason: "max_tokens" });
    const res = await chiama({ ...base, patologie: [] });
    expect(res.status).toBe(502);
    const dati = await res.json();
    expect(dati.errore).toContain("troppo lungo");
    expect(dati.consumo).toEqual({ input: 1000, output: 200 }); // i token spesi si vedono anche se il piano fallisce
  });

  it("la chiave non compare mai nelle risposte di errore", async () => {
    crea.mockRejectedValue(new Error("401 invalid x-api-key sk-ant-SEGRETA"));
    const res = await chiama({ ...base, patologie: [] }, "sk-ant-SEGRETA");
    expect(res.status).toBe(502);
    expect(await res.text()).not.toContain("SEGRETA");
  });

  it("rifiuta richieste fuori misura", async () => {
    for (const corpo of [
      { ...base, pastiPerGiorno: ["pranzo", "pranzo"] },
      { ...base, pastiPerGiorno: ["colazione", "spuntino", "pranzo", "merenda", "cena", "cena"] },
      { ...base, ingredienti: ["a".repeat(81)] },
      { ...base, frequenze: Array(31).fill({ alimento: "pesce", volteSettimana: 1 }) },
    ]) expect((await chiama(corpo)).status).toBe(400);
    expect(crea).not.toHaveBeenCalled();
  });

  it("usa il modello scelto dall'utente e ignora i nomi non ammessi", async () => {
    await chiama({ ...base, patologie: [] }, "sk-x", { piano: "claude-haiku-5-5" });
    expect(modelliUsati().every((m) => m === "claude-haiku-5-5")).toBe(true);
    crea.mockClear();
    await chiama({ ...base, patologie: [] }, "sk-x", { piano: "modello-inventato" });
    expect(modelliUsati().every((m) => m === "claude-sonnet-5-5")).toBe(true);
  });

  it("la revisione si può spegnere dal pannello", async () => {
    const res = await chiama({ ...base, patologie: ["diabete", "ipertensione"] }, "sk-x", { revisione: "off" });
    expect(res.status).toBe(200);
    expect(modelliUsati()).not.toContain("claude-opus-5-5");
  });

  it("riporta i consumi per compito e modello, per il pannello", async () => {
    const dati = await (await chiama({ ...base, patologie: ["diabete", "ipertensione"] }, "sk-x", { revisione: "claude-sonnet-5-5" })).json();
    expect(dati.consumi.revisione).toEqual({ input: 1000, output: 200, modello: "claude-sonnet-5-5" });
    expect(dati.consumi.piano.modello).toBe("claude-sonnet-5-5");
    expect(dati.consumi.piano.input + dati.consumi.revisione.input).toBe(dati.consumo.input);
  });

  it("senza chiave risponde 401 e non chiama l'IA", async () => {
    delete process.env.ANTHROPIC_API_KEY;
    const res = await chiama({ ...base, patologie: [] }, "");
    expect(res.status).toBe(401);
    expect(crea).not.toHaveBeenCalled();
  });
});

describe("API estrai", () => {
  it("rifiuta testi vuoti o troppo lunghi", async () => {
    for (const testo of ["", "a".repeat(501)]) {
      const res = await ESTRAI(new Request("http://x", { method: "POST", headers: { "content-type": "application/json", "x-chiave-ia": "sk-x" }, body: JSON.stringify({ testo }) }));
      expect(res.status).toBe(400);
    }
    expect(crea).not.toHaveBeenCalled();
  });
  it("restituisce gli alimenti letti con il modello economico", async () => {
    crea.mockResolvedValue(ok('{"alimenti":[{"nome":"uova","quantita":2,"unita":"pz"}]}'));
    const res = await ESTRAI(new Request("http://x", { method: "POST", headers: { "content-type": "application/json", "x-chiave-ia": "sk-x" }, body: JSON.stringify({ testo: "due uova" }) }));
    const dati = await res.json();
    expect(dati.ingredienti).toEqual(["uova 2 pz"]);
    expect(modelliUsati()).toEqual(["claude-haiku-5-5"]);
  });
});

describe("API sostituisci con frequenze obbligatorie", () => {
  const conPesceCena = (giorniPesce: number[]) => ({
    giorni: GIORNI.map((nome, i) => ({ nome, pasti: ["colazione", "pranzo", "cena"].map((tipo) => ({
      ...pasto(tipo), ingredienti: tipo === "cena" && giorniPesce.includes(i) ? [{ nome: "branzino", grammi: 200, categoria: "pesce" }] : [{ nome: "mela", grammi: 80 }] })) })),
  });
  const richiesta = { profilo, alimentazione: "mediterranea", frequenze: [{ alimento: "pesce", volteSettimana: 3 }], frequenzeTassative: true };
  const chiamaS = (c: object) => SOSTITUISCI(new Request("http://x", { method: "POST", headers: { "content-type": "application/json", "x-chiave-ia": "sk-x" }, body: JSON.stringify(c) }));
  const senzaPesce = { ...pasto("cena"), nome: "Pollo", ingredienti: [{ nome: "pollo", grammi: 150, categoria: "carne" }, { nome: "patate", grammi: 250, categoria: "tuberi" }] }, conPesce = { ...pasto("cena"), nome: "Salmone", ingredienti: [{ nome: "salmone", grammi: 200, categoria: "pesce" }] };
  const prompts = () => crea.mock.calls.map((c) => c[0].messages[0].content as string);

  it("se il nuovo pasto toglierebbe il pesce da un giorno obbligato, si chiede di nuovo con il vincolo", async () => {
    let n = 0;
    crea.mockImplementation(async () => ok(JSON.stringify(++n === 1 ? senzaPesce : conPesce)));
    const res = await chiamaS({ richiesta, piano: conPesceCena([1, 3, 5]), giorno: 1, pasto: 2 }); // la cena di martedì ha il pesce
    const dati = await res.json();
    expect(res.status).toBe(200);
    expect(dati.piano.giorni[1].pasti[2].nome).toBe("Salmone");
    expect(prompts()).toHaveLength(2);
    expect(prompts()[0]).toContain('DEVE contenere "pesce"');                // il vincolo è già nella prima richiesta
    expect(dati.consumo).toEqual({ input: 2000, output: 400 });              // i token di entrambe le chiamate
  });
  it("un nuovo piatto insensato viene respinto e richiesto; all'ultimo tentativo si accetta con l'avviso", async () => {
    const insensato = { ...pasto("cena"), nome: "Manzo e pollo con riso", ingredienti: [{ nome: "manzo", grammi: 100, categoria: "carne" }, { nome: "pollo", grammi: 100, categoria: "carne" }, { nome: "riso", grammi: 80, categoria: "cereali" }, { nome: "zucchine", grammi: 150, categoria: "verdura" }] };
    const buono = { ...pasto("cena"), nome: "Manzo con patate e zucchine", ingredienti: [{ nome: "manzo", grammi: 150, categoria: "carne" }, { nome: "patate", grammi: 250, categoria: "cereali" }, { nome: "zucchine", grammi: 150, categoria: "verdura" }] };
    // il piano non ha obblighi, ma il piatto non è sensato (due carni): si richiede
    let n = 0;
    crea.mockImplementation(async () => ok(JSON.stringify(++n === 1 ? { ...insensato, ingredienti: [...insensato.ingredienti, { nome: "branzino", grammi: 100, categoria: "pesce" }] } : buono)));
    const res = await chiamaS({ richiesta: { profilo, alimentazione: "mediterranea" }, piano: conPesceCena([]), giorno: 0, pasto: 2 });
    const dati = await res.json();
    expect(dati.piano.giorni[0].pasti[2].nome).toBe("Manzo con patate e zucchine");
    expect(crea).toHaveBeenCalledTimes(2);
    expect(prompts()[1]).toContain("Il piatto proposto aveva questi problemi, evitali:");
    // se anche l'ultimo tentativo è insensato lo si accetta (l'avviso resta visibile), senza bloccare l'utente
    crea.mockReset(); crea.mockImplementation(async () => ok(JSON.stringify({ ...insensato, ingredienti: [...insensato.ingredienti, { nome: "branzino", grammi: 100, categoria: "pesce" }] })));
    const res2 = await chiamaS({ richiesta: { profilo, alimentazione: "mediterranea" }, piano: conPesceCena([]), giorno: 0, pasto: 2 });
    expect(res2.status).toBe(200);
    expect(crea).toHaveBeenCalledTimes(3);
    expect((await res2.json()).avvisi.some((a: { testo: string }) => /unisce/.test(a.testo))).toBe(true);
  });
  it("se un pasto senza pesce non deve ricevere pesce in un giorno che non lo prevede, lo dice all'IA", async () => {
    crea.mockImplementation(async () => ok(JSON.stringify(senzaPesce)));
    await chiamaS({ richiesta, piano: conPesceCena([1, 3, 5]), giorno: 0, pasto: 2 });
    expect(prompts()[0]).toContain('NON deve contenere "pesce"');
  });
  it("dopo 3 tentativi che rompono l'obbligo: nessuna sostituzione, errore chiaro", async () => {
    crea.mockImplementation(async () => ok(JSON.stringify(senzaPesce)));
    const res = await chiamaS({ richiesta, piano: conPesceCena([1, 3, 5]), giorno: 1, pasto: 2 });
    expect(res.status).toBe(409);
    expect((await res.json()).errore).toMatch(/rispetti le frequenze obbligatorie/);
    expect(crea).toHaveBeenCalledTimes(3);
  });
  it("senza l'obbligo si accetta subito, e senza vincoli nella richiesta", async () => {
    crea.mockImplementation(async () => ok(JSON.stringify(senzaPesce)));
    const res = await chiamaS({ richiesta: { ...richiesta, frequenzeTassative: undefined }, piano: conPesceCena([1, 3, 5]), giorno: 1, pasto: 2 });
    expect(res.status).toBe(200);
    expect(crea).toHaveBeenCalledTimes(1);
    expect(prompts()[0]).not.toContain("OBBLIGATORIE");
  });
  it("se il piano non rispettava già l'obbligo (per esempio dopo una modifica dell'utente) la sostituzione non resta bloccata", async () => {
    crea.mockImplementation(async () => ok(JSON.stringify(senzaPesce)));
    const res = await chiamaS({ richiesta, piano: conPesceCena([1]), giorno: 4, pasto: 2 }); // pesce in 1 solo giorno invece di 3
    expect(res.status).toBe(200);
    expect(crea).toHaveBeenCalledTimes(1);
  });
});

describe("API sostituisci", () => {
  const corpo = (extra = {}) => ({
    richiesta: { profilo, alimentazione: "mediterranea" }, piano, giorno: 0, pasto: 1, ...extra,
  });
  const chiamaS = (c: object, chiave = "sk-x") => SOSTITUISCI(new Request("http://x", { method: "POST", headers: { "content-type": "application/json", "x-chiave-ia": chiave }, body: JSON.stringify(c) }));

  it("cambia un pasto con Sonnet e riporta i token", async () => {
    crea.mockResolvedValue(ok(JSON.stringify({ ...pasto("pranzo"), nome: "Altro piatto" })));
    const res = await chiamaS(corpo());
    const dati = await res.json();
    expect(res.status).toBe(200);
    expect(dati.piano.giorni[0].pasti[1].nome).toBe("Altro piatto");
    expect(dati.piano.giorni[0].pasti[0].nome).toBe("Piatto");
    expect(dati.consumo).toEqual({ input: 1000, output: 200 });
    expect(modelliUsati()).toEqual(["claude-sonnet-5-5"]);
  });
  it("rifiuta un pasto inesistente senza chiamare l'IA", async () => {
    expect((await chiamaS(corpo({ pasto: 9 }))).status).toBe(400);
    expect(crea).not.toHaveBeenCalled();
  });
  it("rifiuta un piano fuori misura", async () => {
    const enorme = { giorni: [{ nome: "Lun", pasti: [{ ...pasto("pranzo"), procedimento: "x".repeat(2001) }] }] };
    expect((await chiamaS(corpo({ piano: enorme, pasto: 0 }))).status).toBe(400);
    expect(crea).not.toHaveBeenCalled();
  });
});
