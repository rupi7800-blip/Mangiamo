import type { Richiesta } from "./schema";
import { calcolaMacro, fabbisognoKcal } from "./nutrition";
import { limiteProteineG, ripartizioneFinale } from "./profili";

/** Obiettivo e limite proteine condivisi dalle API. */
export function obiettivoDa(r: Richiesta) {
  const kcal = r.kcalManuali ?? fabbisognoKcal(r.profilo);
  return { obiettivo: calcolaMacro(kcal, ripartizioneFinale(r)), limite: limiteProteineG(r) };
}
