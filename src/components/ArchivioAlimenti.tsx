"use client";
import { useState } from "react";
import { STAGIONI } from "@/lib/stagione";
import { aggiungiAlimento, cambiaStagioni, descriviStagioni, MAX_ALIMENTI, MAX_NOME_ALIMENTO, preparaAlimento, togliAlimento, type AlimentoArchivio } from "@/lib/alimenti";

/** Archivio degli alimenti dell'utente: resta salvato e si toglie solo con il suo comando. */
export default function ArchivioAlimenti({ alimenti, cambia }: { alimenti: AlimentoArchivio[]; cambia: (a: AlimentoArchivio[]) => void }) {
  const [nome, setNome] = useState("");
  const [stagioni, setStagioni] = useState<string[]>([]);
  const [errore, setErrore] = useState("");
  const [daTogliere, setDaTogliere] = useState<string | null>(null);

  const alterna = (l: string[], s: string) => (l.includes(s) ? l.filter((x) => x !== s) : [...l, s]);
  function aggiungi() {
    const a = preparaAlimento(nome, stagioni);
    if (!a) { setErrore("Scrivi il nome dell'alimento."); return; }
    const nuova = aggiungiAlimento(alimenti, a);
    if (!nuova) { setErrore(`L'archivio è pieno (massimo ${MAX_ALIMENTI} alimenti).`); return; }
    cambia(nuova); setNome(""); setStagioni([]); setErrore("");
  }

  return (
    <fieldset><legend>Archivio alimenti</legend>
      <p className="macro">Gli alimenti che scrivi qui restano salvati e non si cancellano da soli: li togli solo tu. L'IA li usa per creare le combinazioni dei pasti. Non scegliere nessuna stagione per «tutto l'anno».</p>
      <div className="riga">
        <label>Alimento <input maxLength={MAX_NOME_ALIMENTO} value={nome} placeholder="es. zucchine" onChange={(e) => { setNome(e.target.value); setErrore(""); }}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); aggiungi(); } }} /></label>
      </div>
      <div className="spunte" role="group" aria-label="Stagioni dell'alimento">
        {STAGIONI.map((s) => (
          <label key={s} className="spunta"><input type="checkbox" checked={stagioni.includes(s)} onChange={() => setStagioni((l) => alterna(l, s))} />{s}</label>
        ))}
      </div>
      <div><button type="button" className="sec pic" onClick={aggiungi}>Aggiungi all'archivio</button></div>
      {errore && <p className="macro" role="alert">{errore}</p>}
      {alimenti.length === 0
        ? <p className="macro">L'archivio è vuoto.</p>
        : (
          <ul className="archivio-alimenti">
            {alimenti.map((a) => (
              <li key={a.id}>
                <b>{a.nome}</b> <span className="macro">({descriviStagioni(a)})</span>
                <div className="spunte" role="group" aria-label={`Stagioni di ${a.nome}`}>
                  {STAGIONI.map((s) => (
                    <label key={s} className="spunta"><input type="checkbox" checked={a.stagioni.length === 0 || a.stagioni.includes(s)}
                      onChange={() => cambia(cambiaStagioni(alimenti, a.id, alterna(a.stagioni.length ? a.stagioni : [...STAGIONI], s)))} />{s}</label>
                  ))}
                </div>
                {daTogliere === a.id
                  ? <>
                    <button type="button" className="sec pic" onClick={() => { cambia(togliAlimento(alimenti, a.id)); setDaTogliere(null); }}>Sì, togli «{a.nome}»</button>
                    <button type="button" className="sec pic" onClick={() => setDaTogliere(null)}>Annulla</button>
                  </>
                  : <button type="button" className="sec pic" onClick={() => setDaTogliere(a.id)}>Togli</button>}
              </li>
            ))}
          </ul>
        )}
    </fieldset>
  );
}
