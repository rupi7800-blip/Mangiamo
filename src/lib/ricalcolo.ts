import type { Esito } from "./famiglia";
import type { Piano } from "./schema";
import { richiestaSchema } from "./schema";
import { analizzaPiano } from "./bilancio";
import { obiettivoDa } from "./calcolo";
import { listaSpesa } from "./spesa";

/**
 * Dopo una modifica fatta dall'utente al piano: rifà i controlli e la lista della spesa, senza chiamare l'IA.
 * Le note della revisione finale (fatte dall'IA sul piano originale) si conservano.
 */
export function ricalcolaEsito(esito: Esito, piano: Piano): Esito {
  const r = richiestaSchema.safeParse(esito.richiesta);
  if (!r.success) return { ...esito, piano, spesa: listaSpesa(piano, []) }; // richiesta non leggibile: si aggiorna solo la spesa
  const { obiettivo, limite } = obiettivoDa(r.data);
  const revisioni = esito.avvisi.filter((a) => a.testo.startsWith("Revisione:"));
  return {
    ...esito, piano,
    avvisi: [...analizzaPiano(piano, r.data, obiettivo, limite), ...revisioni],
    spesa: listaSpesa(piano, r.data.ingredienti),
  };
}
