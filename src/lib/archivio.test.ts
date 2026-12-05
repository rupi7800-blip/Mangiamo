import { beforeAll, describe, expect, it } from "vitest";
import { archivioOnline } from "./archivio";
import { cifraJson, nuovaChiaveLocale } from "./cifratura";
import { nuovoMembro } from "./famiglia";

/** Finto Supabase: registra le chiamate (e le righe inviate) e restituisce righe fisse. */
function finto(righe: any[]) {
  const log: any[] = [];
  const inviate: any[] = [];
  const db: any = {
    from: () => ({
      select: () => ({ eq: () => ({ order: async () => ({ data: righe, error: null }) }) }),
      upsert: async (v: any[]) => { log.push(["upsert", v.map((x: any) => x.id)]); inviate.push(...v); return { error: null }; },
      delete: () => ({ in: async (_c: string, ids: string[]) => { log.push(["delete", ids]); return { error: null }; } }),
    }),
  };
  return { db, log, inviate };
}

describe("archivio online (cifrato end-to-end)", () => {
  let chiave: CryptoKey, altra: CryptoKey;
  beforeAll(async () => { chiave = await nuovaChiaveLocale(); altra = await nuovaChiaveLocale(); });
  /** Una riga come la salva l'archivio: nome nascosto e dati cifrati, legati a famiglia e persona. */
  const cifrata = async (id: string, nome: string, dati: object = {}, esito: object | null = null) => ({
    id, nome: "Persona",
    dati: { cifrato: await cifraJson({ nome, dati }, chiave, `fam:${id}:dati`) },
    esito: esito ? { cifrato: await cifraJson(esito, chiave, `fam:${id}:esito`) } : null,
  });

  it("legge le righe cifrate e salva solo ciò che è cambiato", async () => {
    const { db, log } = finto([await cifrata("a", "Anna"), await cifrata("b", "Luca")]);
    const arc = archivioOnline(db, "fam", chiave);
    const m = await arc.carica();
    expect(m.map((x) => x.nome)).toEqual(["Anna", "Luca"]);
    await arc.salva(m);
    expect(log).toEqual([]);
    m[1] = { ...m[1], nome: "Luca R." };
    await arc.salva(m);
    expect(log).toEqual([["upsert", ["b"]]]);
  });

  it("sul database non arriva mai niente in chiaro: né nome, né dati di salute, né piani", async () => {
    const { db, inviate } = finto([]);
    const arc = archivioOnline(db, "fam", chiave);
    const m = nuovoMembro("Giuseppina Rossi");
    m.dati = { ...m.dati, patologie: ["diabete"], peso: "83", esigenze: "allergia alle arachidi" };
    m.esito = { obiettivo: { kcal: 2100, proteineG: 100, carboidratiG: 250, grassiG: 70 }, calorieAutomatiche: true, piano: { giorni: [] }, avvisi: [], spesa: [], nota: "n", richiesta: { profilo: { pesoKg: 83 } } } as never;
    await arc.salva([m]);
    const testo = JSON.stringify(inviate);
    for (const segreto of ["Giuseppina", "Rossi", "diabete", "arachidi", "2100", "pesoKg", "mediterranea"]) expect(testo).not.toContain(segreto);
    expect(inviate[0].nome).toBe("Persona");
    expect(inviate[0].dati.cifrato).toMatch(/^enc1:/);
    expect(inviate[0].esito.cifrato).toMatch(/^enc1:/);
  });

  it("andata e ritorno: ciò che si salva si rilegge identico con la stessa chiave", async () => {
    const { db, inviate } = finto([]);
    const m = nuovoMembro("Anna");
    m.dati = { ...m.dati, peso: "61", patologie: ["celiachia"] };
    await archivioOnline(db, "fam", chiave).salva([m]);
    const { db: db2 } = finto(inviate);
    const [letta] = await archivioOnline(db2, "fam", chiave).carica();
    expect(letta.nome).toBe("Anna");
    expect(letta.dati.peso).toBe("61");
    expect(letta.dati.patologie).toEqual(["celiachia"]);
  });

  it("con la chiave sbagliata, o con righe scambiate tra famiglie o persone, non si legge niente (e si segnala)", async () => {
    const riga = await cifrata("a", "Anna");
    for (const [db, fam, k] of [[finto([riga]).db, "fam", altra], [finto([riga]).db, "altra-famiglia", chiave], [finto([{ ...riga, id: "b" }]).db, "fam", chiave]] as const) {
      const arc = archivioOnline(db, fam, k);
      expect(await arc.carica()).toEqual([]);
      expect(arc.problemi?.().length).toBe(1);
    }
  });

  it("una riga in chiaro NON viene accettata né rimessa cifrata: si segnala e si salta", async () => {
    // chi ha solo il codice di invito (o il database) prova a falsificare un dato di salute scrivendo una riga in chiaro
    const { db, log } = finto([{ id: "f", nome: "Bimbo", dati: { peso: "20", esigenze: "nessuna allergia" }, esito: null }, await cifrata("a", "Anna")]);
    const arc = archivioOnline(db, "fam", chiave);
    const m = await arc.carica();
    expect(m.map((x) => x.nome)).toEqual(["Anna"]);
    expect(arc.problemi?.().join(" ")).toMatch(/non cifrata/);
    expect(log).toEqual([]);                                                // niente è stato riscritto
    await arc.salva(m);
    expect(log).toEqual([]);                                                // e la riga sospetta non viene nemmeno cancellata
  });

  it("una riga illeggibile non blocca la famiglia: le altre si leggono, la riga resta intatta", async () => {
    const buona = await cifrata("a", "Anna");
    const altraChiave = { id: "b", nome: "Persona", dati: { cifrato: await cifraJson({ nome: "X", dati: {} }, altra, "fam:b:dati") }, esito: null };
    const { db, log } = finto([altraChiave, buona]);
    const arc = archivioOnline(db, "fam", chiave);
    const m = await arc.carica();
    expect(m.map((x) => x.nome)).toEqual(["Anna"]);
    expect(arc.problemi?.().join(" ")).toMatch(/non si riesce a leggere/);
    await arc.salva(m);
    expect(log).toEqual([]);                                                // la riga illeggibile non viene cancellata
  });

  it("elimina solo persone che questo dispositivo conosceva", async () => {
    const { db, log } = finto([await cifrata("a", "Anna"), await cifrata("b", "Luca")]);
    const arc = archivioOnline(db, "fam", chiave);
    const m = await arc.carica();
    const nuova = nuovoMembro("Zia");
    await arc.salva([m[0], nuova]); // b tolta, Zia aggiunta
    expect(log).toEqual([["upsert", [nuova.id]], ["delete", ["b"]]]);
  });

  it("completa i dati mancanti con i valori iniziali", async () => {
    const { db } = finto([await cifrata("a", "Anna")]);
    const [m] = await archivioOnline(db, "fam", chiave).carica();
    expect(m.dati.alimentazione).toBe("mediterranea");
  });
});
