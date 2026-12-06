"use client";
import { useState } from "react";
import { MAX_DA_EVITARE, MAX_NOME_DA_EVITARE, SUGGERIMENTI_DA_EVITARE, aggiungiDaEvitare, normalizza } from "@/lib/da-evitare";

/** Alimenti e piatti che la persona non vuole mangiare: l'IA non li userà e il controllo del piano li segnala. */
export default function DaEvitare({ elenco, cambia, nome }: { elenco: string[]; cambia: (v: string[]) => void; nome: string }) {
  const [testo, setTesto] = useState("");
  const [msg, setMsg] = useState("");
  function aggiungi(t: string) {
    const nuova = aggiungiDaEvitare(elenco, t);
    if (!nuova) {
      setMsg(!t.trim() ? "Scrivi un alimento o un piatto." : elenco.length >= MAX_DA_EVITARE ? `Al massimo ${MAX_DA_EVITARE} voci.` : "È già nell'elenco.");
      return;
    }
    cambia(nuova); setTesto(""); setMsg("");
  }
  const suggeriti = SUGGERIMENTI_DA_EVITARE.filter((s) => !elenco.some((e) => normalizza(e) === normalizza(s)));
  return (
    <div>
      <p className="macro">Alimenti o piatti che {nome} non vuole mangiare (per gusto, intolleranza o scelta): non entreranno nel piano.</p>
      {elenco.length > 0 && (
        <ul className="elenco-evitare" style={{ display: "flex", flexWrap: "wrap", gap: 6, listStyle: "none", padding: 0 }}>
          {elenco.map((e) => (
            <li key={e}><span className="spunta" style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
              {e}<button type="button" className="sec pic" aria-label={`Togli ${e}`} onClick={() => cambia(elenco.filter((x) => x !== e))}>Togli</button>
            </span></li>
          ))}
        </ul>
      )}
      <form className="riga" style={{ alignItems: "flex-end" }} onSubmit={(e) => { e.preventDefault(); aggiungi(testo); }}>
        <label style={{ flex: "2 1 200px" }}>Alimento o piatto
          <input value={testo} maxLength={MAX_NOME_DA_EVITARE} placeholder="es. pesce, lasagne, cipolla" onChange={(e) => setTesto(e.target.value)} /></label>
        <button className="sec" style={{ marginBottom: 6 }}>Aggiungi</button>
      </form>
      {msg && <p className="avviso attenzione" role="alert">{msg}</p>}
      {suggeriti.length > 0 && (
        <div className="riga" aria-label="Suggerimenti">
          {suggeriti.map((s) => <button key={s} type="button" className="sec pic" onClick={() => aggiungi(s)}>+ {s}</button>)}
        </div>
      )}
    </div>
  );
}
