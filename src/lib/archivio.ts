import type { SupabaseClient } from "@supabase/supabase-js";
import { DATI_INIZIALI, leggiFamiglia, type Membro } from "./famiglia";
import { pulisciProdotti } from "./prodotti";
import { cifraJson, decifraJson, èCifrato } from "./cifratura";
import { leggiProtetto, scriviProtetto, type Salvataggio } from "./memoria";

/** Dove si conservano le persone: sul dispositivo oppure online, condivise con la famiglia. */
export interface Archivio {
  carica(): Promise<Membro[]>;
  /** Salva lo stato attuale (solo ciò che è cambiato, nel caso online). */
  salva(membri: Membro[]): Promise<void>;
  readonly condiviso: boolean;
  /** Com'è stato salvato l'ultima volta: "chiaro" se il browser non permette di cifrare. */
  cifratura?(): Salvataggio;
}

const CHIAVE_LOCALE = "mangiamo-famiglia";

// Sul dispositivo i dati (anche di salute) si conservano cifrati con una chiave che il browser non lascia esportare.
let ultimoLocale: Salvataggio = "cifrato";
export const archivioLocale: Archivio = {
  condiviso: false,
  async carica() { return leggiFamiglia(await leggiProtetto(CHIAVE_LOCALE))?.membri ?? []; },
  async salva(membri) { ultimoLocale = await scriviProtetto(CHIAVE_LOCALE, JSON.stringify({ membri, attivo: membri[0]?.id })); },
  cifratura: () => ultimoLocale,
};

type Riga = { id: string; nome: string; dati: unknown; esito: unknown };
type Busta = { cifrato?: unknown } | null;

/** Segnaposto nella colonna del nome: il nome vero è dentro il dato cifrato. */
const NOME_NASCOSTO = "Persona";

/**
 * Archivio online (Supabase) con cifratura end-to-end: nome, dati ed esito dei piani si cifrano QUI, nel browser, con la chiave
 * della famiglia (derivata da una passphrase che il server non conosce). Sul database restano solo testi cifrati.
 * Ogni dato è legato alla sua riga (famiglia, persona, campo): non si può scambiare con un altro.
 */
export function archivioOnline(db: SupabaseClient, famigliaId: string, chiave: CryptoKey): Archivio {
  const ultimo = new Map<string, string>(); // id -> contenuto già salvato
  const impronta = (m: Membro) => JSON.stringify([m.nome, m.dati, m.esito]);
  const contesto = (id: string, campo: string) => `${famigliaId}:${id}:${campo}`;

  async function riga(m: Membro) {
    return {
      id: m.id, famiglia_id: famigliaId, nome: NOME_NASCOSTO,
      dati: { cifrato: await cifraJson({ nome: m.nome, dati: m.dati }, chiave, contesto(m.id, "dati")) },
      esito: m.esito ? { cifrato: await cifraJson(m.esito, chiave, contesto(m.id, "esito")) } : null,
      aggiornata_il: new Date().toISOString(),
    };
  }

  return {
    condiviso: true,
    cifratura: () => "cifrato",
    async carica() {
      const { data, error } = await db.from("persone").select("id,nome,dati,esito")
        .eq("famiglia_id", famigliaId).order("aggiornata_il", { ascending: true });
      if (error) throw error;
      ultimo.clear();
      const vecchie: Membro[] = []; // righe salvate prima della cifratura: si rimettono cifrate subito
      const membri: Membro[] = [];
      for (const r of data as Riga[]) {
        let nome = r.nome, dati = r.dati as Record<string, unknown> | null, esito = (r.esito as Membro["esito"]) ?? null;
        const bd = r.dati as Busta, be = r.esito as Busta;
        if (bd && èCifrato(bd.cifrato)) {
          const c = await decifraJson<{ nome: string; dati: Record<string, unknown> }>(bd.cifrato, chiave, contesto(r.id, "dati"));
          nome = c.nome; dati = c.dati;
          esito = be && èCifrato(be.cifrato) ? await decifraJson<Membro["esito"]>(be.cifrato, chiave, contesto(r.id, "esito")) : null;
        }
        const m: Membro = { id: r.id, nome, dati: { ...DATI_INIZIALI, ...(dati as object), prodotti: pulisciProdotti((dati as { prodotti?: unknown } | null)?.prodotti) }, esito };
        if (bd && èCifrato(bd.cifrato)) ultimo.set(m.id, impronta(m)); else vecchie.push(m);
        membri.push(m);
      }
      if (vecchie.length) {
        try {
          const { error: e } = await db.from("persone").upsert(await Promise.all(vecchie.map(riga)));
          if (!e) vecchie.forEach((m) => ultimo.set(m.id, impronta(m)));
        } catch { /* si riproverà al prossimo salvataggio */ }
      }
      return membri;
    },
    async salva(membri) {
      const cambiati = membri.filter((m) => ultimo.get(m.id) !== impronta(m));
      if (cambiati.length) {
        const { error } = await db.from("persone").upsert(await Promise.all(cambiati.map(riga)));
        if (error) throw error;
        cambiati.forEach((m) => ultimo.set(m.id, impronta(m)));
      }
      // Si eliminano solo le persone che questo dispositivo conosceva: quelle aggiunte da altri restano.
      const presenti = new Set(membri.map((m) => m.id));
      const tolti = [...ultimo.keys()].filter((id) => !presenti.has(id));
      if (tolti.length) {
        const { error } = await db.from("persone").delete().in("id", tolti);
        if (error) throw error;
        tolti.forEach((id) => ultimo.delete(id));
      }
    },
  };
}
