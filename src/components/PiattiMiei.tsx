"use client";
import { useMemo, useState } from "react";
import { TIPI_PASTO } from "@/lib/schema";
import { MAX_PIATTI_ESEMPIO, aggiungiPiattoMio, modificaPiatto, togliPiatto, tuttiIPiatti, type PianoEsempio, type PiattoConFonte } from "@/lib/piani-esempio";
import { PASSO_ELENCO, cercaIn, pagina, perNome } from "@/lib/elenchi";
import BarraElenco from "./BarraElenco";

type Bozza = { pasto: string; nome: string; ingredienti: string };
const daBozza = (b: Bozza) => ({ pasto: b.pasto, nome: b.nome, ingredienti: b.ingredienti.split(/[,;]/).map((x) => x.trim()).filter(Boolean) });

/** I piatti riconosciuti nei file caricati (e quelli scritti a mano): si cercano, si correggono, si tolgono uno per uno, se ne aggiungono. */
export default function PiattiMiei({ piani, cambia }: { piani: PianoEsempio[]; cambia: (p: PianoEsempio[]) => void }) {
  const piatti = useMemo(() => tuttiIPiatti(piani), [piani]);
  const [ricerca, setRicerca] = useState("");
  const [pasto, setPasto] = useState<string>("tutti");
  const [mostrati, setMostrati] = useState(PASSO_ELENCO);
  const [modifica, setModifica] = useState<{ p: PiattoConFonte; b: Bozza } | null>(null);
  const [nuovo, setNuovo] = useState<Bozza>({ pasto: "pranzo", nome: "", ingredienti: "" });
  const [msg, setMsg] = useState("");
  const [prima, setPrima] = useState<{ lista: PianoEsempio[]; testo: string } | null>(null);

  const conteggi = useMemo(() => Object.fromEntries(["tutti", ...TIPI_PASTO].map((t) => [t, t === "tutti" ? piatti.length : piatti.filter((p) => p.pasto === t).length])), [piatti]);
  const visibili = useMemo(() => {
    const l = cercaIn(piatti, ricerca, (p) => `${p.nome} ${p.ingredienti.join(" ")} ${p.pasto} ${p.fonte}`).filter((p) => pasto === "tutti" || p.pasto === pasto);
    return [...l].sort(perNome((p) => p.nome));
  }, [piatti, ricerca, pasto]);
  const { voci, altre } = pagina(visibili, mostrati);

  function aggiungi() {
    const n = aggiungiPiattoMio(piani, daBozza(nuovo));
    if (!n) { setMsg(nuovo.nome.trim() ? "Non posso aggiungerlo: è già presente, oppure hai raggiunto il massimo." : "Scrivi il nome del piatto."); return; }
    cambia(n); setNuovo({ pasto: nuovo.pasto, nome: "", ingredienti: "" }); setMsg("");
  }
  function salva() {
    if (!modifica) return;
    const n = modificaPiatto(piani, modifica.p.pianoId, modifica.p.indice, daBozza(modifica.b));
    if (!n) { setMsg("Non posso salvarlo: il nome manca o c'è già un piatto uguale."); return; }
    cambia(n); setModifica(null); setMsg("");
  }
  const campi = (b: Bozza, set: (b: Bozza) => void) => (
    <div className="riga" style={{ alignItems: "flex-end" }}>
      <label style={{ flex: "2 1 160px" }}>Piatto <input maxLength={100} value={b.nome} onChange={(e) => set({ ...b, nome: e.target.value })} placeholder="es. pasta e ceci" /></label>
      <label style={{ flex: "1 1 110px" }}>Pasto <select value={b.pasto} onChange={(e) => set({ ...b, pasto: e.target.value })}>{TIPI_PASTO.map((t) => <option key={t}>{t}</option>)}</select></label>
      <label style={{ flex: "3 1 220px" }}>Ingredienti principali (separati da virgola) <input value={b.ingredienti} onChange={(e) => set({ ...b, ingredienti: e.target.value })} placeholder="pasta, ceci, rosmarino" /></label>
    </div>
  );

  return (
    <div id="elenco-piatti">
      <h4 style={{ margin: "12px 0 4px" }}>I miei piatti ({piatti.length})</h4>
      <p className="macro">I piatti che l&apos;app ha riconosciuto nei tuoi file, più quelli che scrivi tu. Sono la base dei piani nuovi (soprattutto con la priorità «I miei dati»): correggi quelli letti male e togli quelli che non vuoi più.</p>
      {piatti.length > 0 && (<>
        <div className="schede" role="group" aria-label="Filtra per pasto">
          {["tutti", ...TIPI_PASTO].map((t) => <button key={t} type="button" className={pasto === t ? "on" : ""} aria-pressed={pasto === t} onClick={() => { setPasto(t); setMostrati(PASSO_ELENCO); }}>{t === "tutti" ? "Tutti" : t} ({conteggi[t]})</button>)}
        </div>
        <BarraElenco ricerca={ricerca} cambia={(v) => { setRicerca(v); setMostrati(PASSO_ELENCO); }} mostrate={visibili.length} totale={piatti.length} etichetta="piatti" segnaposto="nome, ingrediente o file" />
        <ul className="piani-esempio">
          {voci.map((p) => {
            const e = modifica && modifica.p.pianoId === p.pianoId && modifica.p.indice === p.indice;
            return (
              <li key={`${p.pianoId}-${p.indice}`}>
                {e ? (<div>{campi(modifica!.b, (b) => setModifica({ p, b }))}
                  <button type="button" className="sec pic" onClick={salva}>Salva</button> <button type="button" className="sec pic" onClick={() => { setModifica(null); setMsg(""); }}>Annulla</button></div>) : (<>
                  <div><b>{p.nome}</b> <span className="macro">· {p.pasto || "pasto non indicato"}{p.ingredienti.length ? ` · ${p.ingredienti.join(", ")}` : ""} · dal file «{p.fonte}»</span></div>
                  <span>
                    <button type="button" className="sec pic" onClick={() => setModifica({ p, b: { pasto: p.pasto, nome: p.nome, ingredienti: p.ingredienti.join(", ") } })}>Correggi</button>{" "}
                    <button type="button" className="sec pic" aria-label={`Togli ${p.nome}`} onClick={() => { setPrima({ lista: piani, testo: `Tolto «${p.nome}».` }); cambia(togliPiatto(piani, p.pianoId, p.indice)); }}>Togli</button>
                  </span></>)}
              </li>
            );
          })}
        </ul>
        {altre > 0 && <button type="button" className="sec" onClick={() => setMostrati((n) => n + PASSO_ELENCO)}>Mostra altri {Math.min(altre, PASSO_ELENCO)} (ne restano {altre})</button>}
        {prima && <p className="macro" role="status">{prima.testo} <button type="button" className="sec pic" onClick={() => { cambia(prima.lista); setPrima(null); }}>Annulla</button></p>}
      </>)}
      <details open={piatti.length === 0}><summary>Scrivi un piatto tuo</summary>
        <form onSubmit={(e) => { e.preventDefault(); aggiungi(); }}>
          {campi(nuovo, setNuovo)}
          <button className="sec pic">Aggiungi ai miei piatti</button>
          <span className="macro"> Al massimo {MAX_PIATTI_ESEMPIO} piatti per gruppo.</span>
        </form>
      </details>
      {msg && <p className="avviso attenzione" role="alert">{msg}</p>}
    </div>
  );
}
