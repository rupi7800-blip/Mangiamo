import { formattaEuro, type RiepilogoCosto } from "@/lib/spesa";
import type { CostoReale } from "@/lib/spese-reali";

/** Costo calcolato con i prezzi veri degli scontrini, accanto alla stima dell'IA. */
export function CostoRealeRiga({ c, stima }: { c: CostoReale; stima: number }) {
  const parziale = c.giorni !== 7;
  const diff = c.settimanale - stima;
  return (
    <div className="costo" aria-live="polite">
      <div>Costo reale con i tuoi prezzi: <b>{formattaEuro(c.totale)}</b>{parziale ? ` per ${c.giorni} ${c.giorni === 1 ? "giorno" : "giorni"}, circa ${formattaEuro(c.settimanale)} a settimana` : " a settimana"}</div>
      <div className="macro">Rispetto alla stima ({formattaEuro(stima)} a settimana): {Math.abs(diff) < 0.005 ? "uguale" : diff > 0 ? `${formattaEuro(diff)} in più` : `${formattaEuro(-diff)} in meno`}. I prezzi veri coprono il {Math.round(c.copertura * 100)}% del peso degli ingredienti{c.copertura < 1 ? "; per il resto uso la stima" : ""}.</div>
      {c.senzaPrezzo.length > 0 && <div className="macro">Senza prezzo vero (carica uno scontrino): {c.senzaPrezzo.join(", ")}.</div>}
    </div>
  );
}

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
