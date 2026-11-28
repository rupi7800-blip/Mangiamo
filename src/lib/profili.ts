import type { Richiesta } from "./schema";
import { RIPARTIZIONI, type Macro } from "./nutrition";

export const REGOLE_ALIMENTAZIONE: Record<string, string> = {
  mediterranea: "Cucina italiana mediterranea: cereali integrali, legumi, pesce, olio extravergine, verdure, poca carne rossa.",
  vegetariana: "Nessuna carne né pesce; uova e latticini ammessi. Attenzione a ferro, B12 e proteine.",
  vegana: "Solo alimenti vegetali. Segnala che serve integrare B12. Combina legumi e cereali per le proteine.",
  "low-carb": "Pochi carboidrati, privilegia proteine, verdure e grassi buoni.",
  chetogenica: "Carboidrati molto bassi (circa 5% delle calorie), grassi alti. Segnala che va seguita con controllo medico.",
  sportiva: "Carboidrati abbondanti attorno agli allenamenti, proteine adeguate al recupero.",
  iperproteica: "Proteine alte a ogni pasto, fonti magre, fibre sufficienti.",
};

export type Patologia = {
  regola: string;
  /** Modifica la ripartizione base [proteine, carboidrati, grassi], se serve. */
  ripartizione?: [number, number, number];
  /** Massimo di proteine in g per kg di peso. */
  maxProteineGKg?: number;
};
export const REGOLE_PATOLOGIE: Record<string, Patologia> = {
  diabete: {
    regola: "Diabete: carboidrati a basso indice glicemico, niente zuccheri semplici, fibre alte, carboidrati distribuiti in modo regolare.",
    ripartizione: [0.2, 0.4, 0.4],
  },
  ipertensione: { regola: "Ipertensione: sale minimo (meno di 5 g al giorno), niente insaccati né cibi in scatola salati, più potassio da frutta e verdura." },
  celiachia: { regola: "Celiachia: vietati glutine, frumento, orzo, segale e contaminazioni. Usa solo cereali senza glutine." },
  "intolleranza-lattosio": { regola: "Intolleranza al lattosio: niente latte e latticini freschi; ammessi prodotti senza lattosio e formaggi stagionati." },
  "colesterolo-alto": { regola: "Colesterolo alto: grassi saturi sotto il 7% delle calorie, più fibre, pesce azzurro e legumi, niente grassi idrogenati." },
  "insufficienza-renale": { regola: "Insufficienza renale: proteine limitate, poco sale, controlla potassio e fosforo.", maxProteineGKg: 0.8 },
};

/** Sceglie la ripartizione: la patologia prevale sull'alimentazione. */
export function ripartizioneFinale(r: Pick<Richiesta, "alimentazione" | "patologie">): [number, number, number] {
  for (const p of r.patologie) {
    const rip = REGOLE_PATOLOGIE[p]?.ripartizione;
    if (rip && r.alimentazione !== "chetogenica") return rip;
  }
  return RIPARTIZIONI[r.alimentazione];
}

export function limiteProteineG(r: Pick<Richiesta, "patologie" | "profilo">): number | undefined {
  const limiti = r.patologie.map((p) => REGOLE_PATOLOGIE[p]?.maxProteineGKg).filter((x): x is number => !!x);
  return limiti.length ? Math.round(Math.min(...limiti) * r.profilo.pesoKg) : undefined;
}

export type Obiettivi = Macro & { limiteProteineG?: number };
