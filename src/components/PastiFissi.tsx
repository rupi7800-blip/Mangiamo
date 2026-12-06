"use client";
import { useState } from "react";
import { GIORNI_SETTIMANA, TIPI_PASTO } from "@/lib/schema";
import { daPasto, pastoVuoto, type Pasto } from "@/lib/pasto-utente";
import { MAX_PASTI_FISSI, nomiGiorni, perTipo, type PastoFisso } from "@/lib/pasti-fissi";
import { nuovoId } from "@/lib/famiglia";
import EditorPasto from "./EditorPasto";

/** I pasti preferiti dell'utente: catalogati per tipo, ognuno con i giorni in cui mangiarlo. */
export default function PastiFissi({ fissi, cambia, applica }: {
  fissi: PastoFisso[]; cambia: (v: PastoFisso[]) => void;
  /** Se c'è già un piano: mette subito i pasti fissi nei giorni scelti. */
  applica?: () => void;
}) {
  const [aperto, setAperto] = useState<{ id: string | null; tipo: string; giorni: number[] } | null>(null);
  const [errore, setErrore] = useState("");
  const inModifica = aperto?.id ? fissi.find((f) => f.id === aperto.id) : undefined;

  function salva(p: Pasto) {
    if (!aperto) return;
    if (!aperto.giorni.length) { setErrore("Scegli almeno un giorno."); return; }
    const nuovo: PastoFisso = { id: aperto.id ?? nuovoId(), giorni: aperto.giorni, pasto: { ...p, manuale: true } };
    cambia(aperto.id ? fissi.map((f) => (f.id === aperto.id ? nuovo : f)) : [...fissi, nuovo]);
    setAperto(null); setErrore("");
  }
  const tuttiIGiorni = [0, 1, 2, 3, 4, 5, 6];

  return (
    <div>
      {fissi.length === 0 && !aperto && (
        <p className="macro">Nessun pasto fisso. Scrivi i tuoi pasti preferiti, scegli il tipo e i giorni: entreranno nel piano al posto di quelli proposti.</p>
      )}
      {perTipo(fissi).map((g) => (
        <div key={g.tipo}>
          <h4 style={{ margin: "10px 0 4px", textTransform: "capitalize" }}>{g.tipo}</h4>
          <ul>{g.fissi.map((f) => (
            <li key={f.id}>
              <span><b>{f.pasto.nome}</b> · {Math.round(f.pasto.kcal)} kcal · <em>{nomiGiorni(f.giorni)}</em></span>{" "}
              <button type="button" className="sec pic" onClick={() => { setErrore(""); setAperto({ id: f.id, tipo: f.pasto.tipo, giorni: f.giorni }); }}>Modifica</button>{" "}
              <button type="button" className="sec pic" aria-label={`Togli ${f.pasto.nome}`} onClick={() => cambia(fissi.filter((x) => x.id !== f.id))}>Togli</button>
            </li>
          ))}</ul>
        </div>
      ))}

      {aperto ? (
        <div className="scheda">
          <fieldset><legend>In quali giorni lo mangi?</legend>
            <div className="riga">
              {GIORNI_SETTIMANA.map((nome, i) => (
                <label className="spunta" key={nome}>
                  <input type="checkbox" checked={aperto.giorni.includes(i)}
                    onChange={() => setAperto({ ...aperto, giorni: aperto.giorni.includes(i) ? aperto.giorni.filter((x) => x !== i) : [...aperto.giorni, i].sort() })} />{nome}
                </label>
              ))}
            </div>
            <div className="riga">
              <button type="button" className="sec pic" onClick={() => setAperto({ ...aperto, giorni: tuttiIGiorni })}>Tutti</button>
              <button type="button" className="sec pic" onClick={() => setAperto({ ...aperto, giorni: [0, 1, 2, 3, 4] })}>Lunedì–venerdì</button>
              <button type="button" className="sec pic" onClick={() => setAperto({ ...aperto, giorni: [5, 6] })}>Fine settimana</button>
            </div>
            {errore && <p className="avviso attenzione" role="alert">{errore}</p>}
          </fieldset>
          <EditorPasto key={aperto.id ?? "nuovo"} nuovo={!inModifica} tipoModificabile titolo={inModifica ? "Modifica il pasto fisso" : "Nuovo pasto fisso"} etichetta="Salva il pasto fisso"
            iniziale={inModifica ? daPasto(inModifica.pasto) : pastoVuoto(TIPI_PASTO[0])}
            salva={salva} annulla={() => { setAperto(null); setErrore(""); }} />
        </div>
      ) : (
        <div className="riga" style={{ marginTop: 8 }}>
          <button type="button" className="sec" disabled={fissi.length >= MAX_PASTI_FISSI}
            onClick={() => { setErrore(""); setAperto({ id: null, tipo: TIPI_PASTO[0], giorni: tuttiIGiorni }); }}>Aggiungi un pasto fisso</button>
          {applica && fissi.length > 0 && <button type="button" className="sec" onClick={applica}>Metti subito nel piano</button>}
        </div>
      )}
    </div>
  );
}
