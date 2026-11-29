import type { SupabaseClient } from "@supabase/supabase-js";
import { DATI_INIZIALI, leggiFamiglia, type Membro } from "./famiglia";
import { pulisciProdotti } from "./prodotti";

/** Dove si conservano le persone: sul dispositivo oppure online, condivise con la famiglia. */
export interface Archivio {
  carica(): Promise<Membro[]>;
  /** Salva lo stato attuale (solo ciò che è cambiato, nel caso online). */
  salva(membri: Membro[]): Promise<void>;
  readonly condiviso: boolean;
}

const CHIAVE_LOCALE = "mangiamo-famiglia";

export const archivioLocale: Archivio = {
  condiviso: false,
  async carica() {
    try { return leggiFamiglia(localStorage.getItem(CHIAVE_LOCALE))?.membri ?? []; } catch { return []; }
  },
  async salva(membri) {
    try { localStorage.setItem(CHIAVE_LOCALE, JSON.stringify({ membri, attivo: membri[0]?.id })); } catch {}
  },
};

type Riga = { id: string; nome: string; dati: unknown; esito: unknown };

export function archivioOnline(db: SupabaseClient, famigliaId: string): Archivio {
  const ultimo = new Map<string, string>(); // id -> contenuto già salvato

  const impronta = (m: Membro) => JSON.stringify([m.nome, m.dati, m.esito]);

  return {
    condiviso: true,
    async carica() {
      const { data, error } = await db.from("persone").select("id,nome,dati,esito")
        .eq("famiglia_id", famigliaId).order("aggiornata_il", { ascending: true });
      if (error) throw error;
      ultimo.clear();
      return (data as Riga[]).map((r) => {
        const m: Membro = { id: r.id, nome: r.nome, dati: { ...DATI_INIZIALI, ...(r.dati as object), prodotti: pulisciProdotti((r.dati as { prodotti?: unknown } | null)?.prodotti) }, esito: (r.esito as Membro["esito"]) ?? null };
        ultimo.set(m.id, impronta(m));
        return m;
      });
    },
    async salva(membri) {
      const cambiati = membri.filter((m) => ultimo.get(m.id) !== impronta(m));
      if (cambiati.length) {
        const { error } = await db.from("persone").upsert(cambiati.map((m) => ({
          id: m.id, famiglia_id: famigliaId, nome: m.nome, dati: m.dati, esito: m.esito, aggiornata_il: new Date().toISOString(),
        })));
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
