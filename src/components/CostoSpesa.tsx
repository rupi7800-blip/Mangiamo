import { formattaEuro, type RiepilogoCosto } from "@/lib/spesa";

/** Totale stimato della spesa di un piano, con il confronto con il budget settimanale. */
export function CostoSpesa({ r }: { r: RiepilogoCosto }) {
  const parziale = r.giorni !== 7;
  return (
    <div className="costo" aria-live="polite">
      <div>
        Costo stimato della spesa: <b>{formattaEuro(r.totale)}</b>
        {parziale ? ` per ${r.giorni} ${r.giorni === 1 ? "giorno" : "giorni"}, circa ${formattaEuro(r.settimanale)} a settimana` : " a settimana"}
      </div>
      {r.differenza !== undefined && r.budget !== undefined && (
        <div className={r.differenza >= 0 ? "costo-ok" : "costo-sopra"}>
          Budget settimanale {formattaEuro(r.budget)}: {r.differenza >= 0 ? `restano ${formattaEuro(r.differenza)}` : `superato di ${formattaEuro(-r.differenza)}`}
        </div>
      )}
      <div className="macro">Stima sui prezzi medi, calcolata dall&apos;IA: comprende anche gli ingredienti che hai già in casa.</div>
    </div>
  );
}

/** Totale della famiglia: somma dei piani, con il dettaglio per persona. */
export function CostoFamiglia({ righe, totale }: {
  righe: { nome: string; settimanale: number }[];
  totale: { settimanale: number; budget?: number; differenza?: number };
}) {
  return (
    <div className="costo" aria-live="polite">
      <div>Totale stimato della famiglia: <b>{formattaEuro(totale.settimanale)}</b> a settimana</div>
      {righe.length > 1 && <div className="macro">{righe.map((r) => `${r.nome} ${formattaEuro(r.settimanale)}`).join(" · ")}</div>}
      {totale.differenza !== undefined && totale.budget !== undefined && (
        <div className={totale.differenza >= 0 ? "costo-ok" : "costo-sopra"}>
          Budget della famiglia {formattaEuro(totale.budget)}: {totale.differenza >= 0 ? `restano ${formattaEuro(totale.differenza)}` : `superato di ${formattaEuro(-totale.differenza)}`}
        </div>
      )}
      <div className="macro">Stima sui prezzi medi, calcolata dall&apos;IA: comprende anche gli ingredienti che hai già in casa.</div>
    </div>
  );
}
