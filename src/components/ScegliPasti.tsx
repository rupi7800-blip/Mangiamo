"use client";
import { MODI_PASTI, NOMI_MODI, type ModoPasti } from "@/lib/pasti-famiglia";

/** Come si preparano i pasti quando il piano è per più persone: differenti, uguali, oppure uguali con quantità diverse. */
export default function ScegliPasti({ modo, cambia, id }: { modo: ModoPasti; cambia: (m: ModoPasti) => void; id: string }) {
  return (
    <div className="nucleo" role="radiogroup" aria-label="Pasti della famiglia">
      <b>Pasti della famiglia</b>
      {MODI_PASTI.map((m) => (
        <label className="spunta" key={m}>
          <input type="radio" name={`pasti-fam-${id}`} checked={modo === m} onChange={() => cambia(m)} />
          {NOMI_MODI[m].nome} <span className="macro">— {NOMI_MODI[m].spiega}</span>
        </label>
      ))}
      {modo !== "diversi" && <p className="macro">Il piano si crea sulla persona attiva (o sulla prima scelta) e vale per tutti: contano le sue scelte di alimentazione, esigenze e pasti. Gli avvisi di ciascuno si ricalcolano sul suo profilo.</p>}
    </div>
  );
}
