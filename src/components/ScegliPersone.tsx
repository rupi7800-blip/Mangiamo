"use client";
import type { Membro } from "@/lib/famiglia";
import { membriDelNucleo } from "@/lib/famiglia";

/**
 * Chi fa parte del piano e della lista della spesa della famiglia: tutto il nucleo oppure alcune persone scelte.
 * La scelta vale per «Crea i piani per la famiglia», per la spesa della famiglia, per i costi e per l'esportazione.
 */
export default function ScegliPersone({ membri, scelti, setScelti, cambia, tutti, id }: {
  membri: Membro[]; scelti: boolean; setScelti: (v: boolean) => void;
  cambia: (id: string, incluso: boolean) => void; tutti: () => void; id: string;
}) {
  const nucleo = membriDelNucleo(membri);
  return (
    <div className="nucleo" role="group" aria-label="Chi fa parte del piano e della spesa">
      <b>Piano e spesa della famiglia: per chi?</b>
      <label className="spunta"><input type="radio" name={`nucleo-${id}`} checked={!scelti} onChange={tutti} />Tutto il nucleo ({membri.length} persone)</label>
      <label className="spunta"><input type="radio" name={`nucleo-${id}`} checked={scelti} onChange={() => setScelti(true)} />Scelgo le persone</label>
      {scelti && (
        <div className="chips" aria-label="Persone incluse">
          {membri.map((m) => (
            <label className="spunta" key={m.id}>
              <input type="checkbox" checked={m.dati.incluso !== false} onChange={(e) => cambia(m.id, e.target.checked)} />{m.nome}
            </label>
          ))}
        </div>
      )}
      {scelti && nucleo.length === 0 && <p className="avviso attenzione" role="alert">Seleziona almeno una persona.</p>}
      <p className="macro">{scelti ? `Incluse: ${nucleo.map((m) => m.nome).join(", ") || "nessuna"}.` : "Sono incluse tutte le persone."}</p>
    </div>
  );
}
