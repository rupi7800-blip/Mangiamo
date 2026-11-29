import type { Dati } from "./famiglia";
import { costruisciCorpo } from "./famiglia";
import { metabolismoBasale, type Macro } from "./nutrition";
import { obiettivoDa } from "./calcolo";
import { richiestaSchema } from "./schema";

export type Riepilogo = {
  basale: number; obiettivo: Macro; automatico: boolean; limiteProteineG?: number;
};

/** Fabbisogno calcolato subito dai dati del modulo (stesse formule del server), oppure null se i dati sono incompleti. */
export function riepilogoFabbisogno(d: Dati): Riepilogo | null {
  const r = richiestaSchema.safeParse(costruisciCorpo(d));
  if (!r.success) return null;
  const { obiettivo, limite } = obiettivoDa(r.data);
  return { basale: metabolismoBasale(r.data.profilo), obiettivo, automatico: r.data.kcalManuali === undefined, limiteProteineG: limite };
}
