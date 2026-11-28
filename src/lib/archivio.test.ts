import { describe, expect, it } from "vitest";
import { archivioOnline } from "./archivio";
import { nuovoMembro } from "./famiglia";

/** Finto Supabase: registra le chiamate e restituisce righe fisse. */
function finto(righe: any[]) {
  const log: any[] = [];
  const db: any = {
    from: () => ({
      select: () => ({ eq: () => ({ order: async () => ({ data: righe, error: null }) }) }),
      upsert: async (v: any) => { log.push(["upsert", v.map((x: any) => x.id)]); return { error: null }; },
      delete: () => ({ in: async (_c: string, ids: string[]) => { log.push(["delete", ids]); return { error: null }; } }),
    }),
  };
  return { db, log };
}

describe("archivio online", () => {
  const r = (id: string, nome: string) => ({ id, nome, dati: {}, esito: null });

  it("salva solo ciò che è cambiato", async () => {
    const { db, log } = finto([r("a", "Anna"), r("b", "Luca")]);
    const arc = archivioOnline(db, "fam");
    const m = await arc.carica();
    await arc.salva(m);
    expect(log).toEqual([]);
    m[1] = { ...m[1], nome: "Luca R." };
    await arc.salva(m);
    expect(log).toEqual([["upsert", ["b"]]]);
  });

  it("elimina solo persone che questo dispositivo conosceva", async () => {
    const { db, log } = finto([r("a", "Anna"), r("b", "Luca")]);
    const arc = archivioOnline(db, "fam");
    const m = await arc.carica();
    const nuova = nuovoMembro("Zia");
    await arc.salva([m[0], nuova]); // b tolta, Zia aggiunta
    expect(log).toEqual([["upsert", [nuova.id]], ["delete", ["b"]]]);
  });

  it("completa i dati mancanti con i valori iniziali", async () => {
    const { db } = finto([r("a", "Anna")]);
    const [m] = await archivioOnline(db, "fam").carica();
    expect(m.dati.alimentazione).toBe("mediterranea");
  });
});
