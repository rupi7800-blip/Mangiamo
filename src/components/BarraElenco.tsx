import { contatore } from "@/lib/elenchi";

/** Ricerca e conteggio di una lista: appare quando la lista ha abbastanza voci da farne servire una. */
export default function BarraElenco({ ricerca, cambia, mostrate, totale, etichetta, segnaposto, soglia = 8 }: {
  ricerca: string; cambia: (v: string) => void; mostrate: number; totale: number; etichetta: string; segnaposto?: string; soglia?: number;
}) {
  if (totale <= soglia && !ricerca) return <p className="macro" role="status">{totale} {etichetta}</p>;
  return (
    <div className="riga" style={{ alignItems: "flex-end" }}>
      <label style={{ flex: "2 1 200px" }}>Cerca in {etichetta}
        <input type="search" value={ricerca} placeholder={segnaposto ?? "scrivi una o più parole"} onChange={(e) => cambia(e.target.value)} /></label>
      {ricerca && <button type="button" className="sec pic" style={{ marginBottom: 6 }} onClick={() => cambia("")}>Cancella la ricerca</button>}
      <span className="macro" style={{ marginBottom: 10 }} role="status">{contatore(mostrate, totale)} {etichetta}{mostrate === 0 && ricerca ? ": nessun risultato" : ""}</span>
    </div>
  );
}
