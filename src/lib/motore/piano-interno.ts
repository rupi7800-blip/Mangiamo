/** Piani senza IA: il motore interno compone, qui si prova con più varianti, si controlla e si prepara l'esito come quello dell'IA. */
import { richiestaSchema, type Piano, type Richiesta } from "../schema";
import { analizzaPiano, type Avviso } from "../bilancio";
import { obiettivoDa } from "../calcolo";
import { listaSpesa } from "../spesa";
import { descriviObblighi, frequenzeRispettate, rispettaFrequenze } from "../frequenze";
import type { Esito } from "../famiglia";
import { generaPianoInterno, sostituisciPastoInterno } from "./motore";

export const NOTA_INTERNA = "Piano creato dal software interno, senza IA. Indicazioni generali, non sostituiscono il parere di medico o dietista.";
const TENTATIVI = 12;
const peso = (a: Avviso[]) => a.reduce((t, x) => t + (x.gravita === "grave" ? 100 : x.gravita === "attenzione" ? 1 : 0), 0);

/** Crea il piano di una persona con il solo software interno. */
export function creaPianoInterno(corpo: unknown, seme?: number): { esito: Esito } | { errore: string } {
  const parsed = richiestaSchema.safeParse(corpo);
  if (!parsed.success) return { errore: "Dati non validi: controlla il profilo." };
  const r: Richiesta = parsed.data;
  const { obiettivo, limite } = obiettivoDa(r);
  const inizio = seme ?? Math.floor(Math.random() * 2 ** 31);
  let migliore: { piano: Piano; avvisi: Avviso[]; note: string[] } | null = null;
  for (let t = 0; t < TENTATIVI; t++) {
    const g = generaPianoInterno(r, obiettivo, { seme: inizio + t * 7919, limiteProteineG: limite });
    let piano = g.piano;
    if (r.frequenzeTassative && r.frequenze.length && !frequenzeRispettate(piano, r.frequenze, r.giorni)) {
      const f = rispettaFrequenze(piano, r.frequenze, r.giorni);
      if (!f.rispettato) continue;
      piano = f.piano;
    }
    const avvisi = analizzaPiano(piano, r, obiettivo, limite);
    if (!migliore || peso(avvisi) < peso(migliore.avvisi)) migliore = { piano, avvisi, note: g.note };
    if (peso(avvisi) === 0) break;
  }
  if (!migliore) return { errore: "Non sono riuscito a costruire un piano che rispetti tutte le frequenze obbligatorie: riprova, oppure riduci gli obblighi o controlla che non siano in contraddizione." };
  const obblighi: Avviso[] = r.frequenzeTassative && r.frequenze.length ? descriviObblighi(migliore.piano, r.frequenze, r.giorni).map((testo) => ({ gravita: "info" as const, testo })) : [];
  const info: Avviso[] = [{ gravita: "info", testo: "Piano creato dal software interno, senza IA." }, ...migliore.note.map((testo) => ({ gravita: "info" as const, testo }))];
  return {
    esito: {
      obiettivo, calorieAutomatiche: r.kcalManuali === undefined, piano: migliore.piano, avvisi: [...migliore.avvisi, ...obblighi, ...info],
      spesa: listaSpesa(migliore.piano, r.ingredienti), nota: NOTA_INTERNA, richiesta: corpo,
    },
  };
}

/** Sostituisce un pasto con il solo software interno. */
export function cambiaPastoInterno(esito: Esito, giorno: number, pasto: number): { esito: Esito } | { errore: string } {
  const r = richiestaSchema.safeParse(esito.richiesta);
  if (!r.success) return { errore: "Dati non validi: crea di nuovo il piano." };
  const { obiettivo, limite } = obiettivoDa(r.data);
  const inizio = Math.floor(Math.random() * 2 ** 31);
  const obbligo = r.data.frequenzeTassative === true && r.data.frequenze.length > 0;
  const primaOk = !obbligo || frequenzeRispettate(esito.piano, r.data.frequenze, r.data.giorni);
  for (let t = 0; t < 8; t++) {
    const piano = sostituisciPastoInterno(r.data, obiettivo, esito.piano, giorno, pasto, { seme: inizio + t * 104729, limiteProteineG: limite });
    if (!piano) continue;
    if (obbligo && primaOk && !frequenzeRispettate(piano, r.data.frequenze, r.data.giorni)) continue;
    return { esito: { ...esito, piano, avvisi: analizzaPiano(piano, r.data, obiettivo, limite), spesa: listaSpesa(piano, r.data.ingredienti) } };
  }
  return { errore: "Non trovo un pasto alternativo adatto: riprova o scrivilo tu." };
}
