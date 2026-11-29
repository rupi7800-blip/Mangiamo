"use client";
import { kcalPerPasto } from "@/lib/nutrition";
import {
  MAX_QUOTA, MIN_QUOTA, inTesto, normalizzaRiparto, ripartoPredefinito, ripartoValido, sommaRiparto, type RipartoTesto,
} from "@/lib/riparto";

/** Come dividere le calorie della giornata tra i pasti scelti: valori di partenza oppure percentuali scelte dall'utente. */
export default function RipartoPasti({ tipi, riparto, cambia, kcalGiorno }: {
  tipi: string[]; riparto: RipartoTesto; cambia: (r: RipartoTesto) => void; kcalGiorno?: number;
}) {
  if (tipi.length < 2) return null; // con un solo pasto, tutte le calorie vanno lì
  const personale = Object.keys(riparto).length > 0;
  const valido = ripartoValido(riparto, tipi);
  const somma = sommaRiparto(riparto, tipi);
  const attuale = personale ? valido : ripartoPredefinito(tipi);
  const kcal = kcalGiorno ? kcalPerPasto(kcalGiorno, tipi, attuale) : undefined;

  return (
    <div className="scheda">
      <b>Calorie tra i pasti</b>
      <label className="spunta" style={{ marginTop: 8 }}>
        <input type="checkbox" checked={personale} onChange={() => cambia(personale ? {} : inTesto(ripartoPredefinito(tipi)))} />
        Scelgo io la distribuzione
      </label>

      {!personale && (
        <p className="macro">
          Distribuzione di partenza: {tipi.map((t) => `${t} ${(attuale ?? {})[t]}%${kcal ? ` (circa ${kcal[t]} kcal)` : ""}`).join(" · ")}.
        </p>
      )}

      {personale && (<>
        <div className="riga">
          {tipi.map((t) => (
            <label key={t} style={{ flex: "1 1 90px" }}>{t} (%)
              <input type="number" inputMode="numeric" min={MIN_QUOTA} max={MAX_QUOTA} value={riparto[t] ?? ""}
                onChange={(e) => cambia({ ...riparto, [t]: e.target.value })} />
              <span className="macro">{valido && kcal ? `circa ${kcal[t]} kcal` : "—"}</span>
            </label>
          ))}
        </div>
        <p className="macro" role="status">
          {!valido
            ? `Scrivi una percentuale da ${MIN_QUOTA} a ${MAX_QUOTA} per ogni pasto: finché non sono tutte valide si usano i valori di partenza.`
            : somma === 100 ? "Totale 100%."
            : `Totale ${somma}%: l'app lo porta a 100 mantenendo le proporzioni.`}
        </p>
        <div className="riga">
          <button type="button" className="sec pic" disabled={!valido || somma === 100}
            onClick={() => valido && cambia(inTesto(normalizzaRiparto(valido)))}>Porta a 100</button>
          <button type="button" className="sec pic" onClick={() => cambia(inTesto(ripartoPredefinito(tipi)))}>Valori di partenza</button>
        </div>
      </>)}
    </div>
  );
}
