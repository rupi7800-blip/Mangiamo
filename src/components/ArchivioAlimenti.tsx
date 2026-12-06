"use client";
import { useMemo, useState } from "react";
import { STAGIONI } from "@/lib/stagione";
import { aggiungiAlimento, cambiaStagioni, descriviStagioni, MAX_ALIMENTI, MAX_NOME_ALIMENTO, preparaAlimento, type AlimentoArchivio } from "@/lib/alimenti";
import { PASSO_ELENCO, cercaIn, pagina, perNome } from "@/lib/elenchi";
import BarraElenco from "./BarraElenco";

type FiltroStagione = "tutte" | (typeof STAGIONI)[number] | "tutto-anno";
type Ordine = "az" | "recenti";

/** Archivio degli alimenti dell'utente: resta salvato e si toglie solo con il suo comando. */
export default function ArchivioAlimenti({ alimenti, cambia }: { alimenti: AlimentoArchivio[]; cambia: (a: AlimentoArchivio[]) => void }) {
  const [nome, setNome] = useState("");
  const [stagioni, setStagioni] = useState<string[]>([]);
  const [errore, setErrore] = useState("");
  const [ricerca, setRicerca] = useState("");
  const [filtro, setFiltro] = useState<FiltroStagione>("tutte");
  const [ordine, setOrdine] = useState<Ordine>("az");
  const [mostrati, setMostrati] = useState(PASSO_ELENCO);
  const [aperto, setAperto] = useState<string | null>(null); // alimento di cui si modificano le stagioni
  const [scelti, setScelti] = useState<string[]>([]);
  const [selezione, setSelezione] = useState(false);
  const [conferma, setConferma] = useState(false);
  const [prima, setPrima] = useState<{ lista: AlimentoArchivio[]; testo: string } | null>(null); // per annullare l'ultima rimozione

  const alterna = (l: string[], s: string) => (l.includes(s) ? l.filter((x) => x !== s) : [...l, s]);
  function aggiungi() {
    const a = preparaAlimento(nome, stagioni);
    if (!a) { setErrore("Scrivi il nome dell'alimento."); return; }
    const nuova = aggiungiAlimento(alimenti, a);
    if (!nuova) { setErrore(`L'archivio è pieno (massimo ${MAX_ALIMENTI} alimenti).`); return; }
    cambia(nuova); setNome(""); setStagioni([]); setErrore("");
  }

  const conteggi = useMemo(() => {
    const c: Record<string, number> = { tutte: alimenti.length, "tutto-anno": alimenti.filter((a) => a.stagioni.length === 0).length };
    for (const s of STAGIONI) c[s] = alimenti.filter((a) => a.stagioni.includes(s)).length;
    return c;
  }, [alimenti]);
  const visibili = useMemo(() => {
    let l = cercaIn(alimenti, ricerca, (a) => `${a.nome} ${descriviStagioni(a)}`);
    if (filtro === "tutto-anno") l = l.filter((a) => a.stagioni.length === 0);
    else if (filtro !== "tutte") l = l.filter((a) => a.stagioni.includes(filtro));
    return ordine === "az" ? [...l].sort(perNome((a) => a.nome)) : [...l].reverse();
  }, [alimenti, ricerca, filtro, ordine]);
  const { voci, altre } = pagina(visibili, mostrati);
  const ripristina = () => { setMostrati(PASSO_ELENCO); };
  const togli = (ids: string[], testo: string) => { setPrima({ lista: alimenti, testo }); cambia(alimenti.filter((a) => !ids.includes(a.id))); };
  const togliScelti = () => { togli(scelti, `Tolti ${scelti.length} alimenti.`); setScelti([]); setConferma(false); setSelezione(false); };

  return (
    <fieldset id="elenco-alimenti"><legend>Archivio alimenti ({alimenti.length})</legend>
      <p className="macro">Gli alimenti che scrivi qui restano salvati e non si cancellano da soli: li togli solo tu. L&apos;IA li usa per creare le combinazioni dei pasti. Non scegliere nessuna stagione per «tutto l&apos;anno».</p>
      <div className="riga">
        <label>Alimento <input maxLength={MAX_NOME_ALIMENTO} value={nome} placeholder="es. zucchine" onChange={(e) => { setNome(e.target.value); setErrore(""); }}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); aggiungi(); } }} /></label>
      </div>
      <div className="spunte" role="group" aria-label="Stagioni dell'alimento">
        {STAGIONI.map((s) => (
          <label key={s} className="spunta"><input type="checkbox" checked={stagioni.includes(s)} onChange={() => setStagioni((l) => alterna(l, s))} />{s}</label>
        ))}
      </div>
      <div><button type="button" className="sec pic" onClick={aggiungi}>Aggiungi all&apos;archivio</button></div>
      {errore && <p className="macro" role="alert">{errore}</p>}

      {alimenti.length === 0 ? <p className="macro">L&apos;archivio è vuoto: aggiungi un alimento qui sopra, caricalo da un file o cercalo sul web.</p> : (<>
        <div className="schede" role="group" aria-label="Filtra per stagione">
          {(["tutte", ...STAGIONI, "tutto-anno"] as FiltroStagione[]).map((f) => (
            <button key={f} type="button" className={filtro === f ? "on" : ""} aria-pressed={filtro === f} onClick={() => { setFiltro(f); ripristina(); }}>
              {f === "tutte" ? "Tutti" : f === "tutto-anno" ? "Tutto l'anno" : f} ({conteggi[f]})</button>
          ))}
        </div>
        <BarraElenco ricerca={ricerca} cambia={(v) => { setRicerca(v); ripristina(); }} mostrate={visibili.length} totale={alimenti.length} etichetta="alimenti" segnaposto="es. zucch" />
        <div className="riga">
          <label>Ordine <select value={ordine} onChange={(e) => setOrdine(e.target.value as Ordine)}><option value="az">Dalla A alla Z</option><option value="recenti">Ultimi aggiunti per primi</option></select></label>
          <button type="button" className="sec pic" onClick={() => { setSelezione((v) => !v); setScelti([]); setConferma(false); }}>{selezione ? "Esci dalla selezione" : "Seleziona più alimenti"}</button>
          {selezione && <>
            <button type="button" className="sec pic" onClick={() => setScelti(visibili.map((a) => a.id))}>Scegli tutti quelli trovati ({visibili.length})</button>
            {scelti.length > 0 && (conferma
              ? <><button type="button" className="sec pic" onClick={togliScelti}>Sì, togli {scelti.length} {scelti.length === 1 ? "alimento" : "alimenti"}</button><button type="button" className="sec pic" onClick={() => setConferma(false)}>Annulla</button></>
              : <button type="button" className="sec pic" onClick={() => setConferma(true)}>Togli i {scelti.length} scelti</button>)}
          </>}
        </div>
        <ul className="archivio-alimenti compatto">
          {voci.map((a) => (
            <li key={a.id}>
              {selezione && <input type="checkbox" aria-label={`Scegli ${a.nome}`} checked={scelti.includes(a.id)} onChange={() => { setScelti((l) => alterna(l, a.id)); setConferma(false); }} />}{" "}
              <b>{a.nome}</b> <span className="macro">({descriviStagioni(a)})</span>{" "}
              {!selezione && <>
                <button type="button" className="sec pic" aria-expanded={aperto === a.id} onClick={() => setAperto(aperto === a.id ? null : a.id)}>Stagioni</button>{" "}
                <button type="button" className="sec pic" aria-label={`Togli ${a.nome}`} onClick={() => togli([a.id], `Tolto «${a.nome}».`)}>Togli</button>
              </>}
              {aperto === a.id && !selezione && (
                <div className="spunte" role="group" aria-label={`Stagioni di ${a.nome}`}>
                  {STAGIONI.map((s) => (
                    <label key={s} className="spunta"><input type="checkbox" checked={a.stagioni.length === 0 || a.stagioni.includes(s)}
                      onChange={() => cambia(cambiaStagioni(alimenti, a.id, alterna(a.stagioni.length ? a.stagioni : [...STAGIONI], s)))} />{s}</label>
                  ))}
                </div>
              )}
            </li>
          ))}
        </ul>
        {altre > 0 && <button type="button" className="sec" onClick={() => setMostrati((n) => n + PASSO_ELENCO)}>Mostra altri {Math.min(altre, PASSO_ELENCO)} (ne restano {altre})</button>}
        {prima && <p className="macro" role="status">{prima.testo} <button type="button" className="sec pic" onClick={() => { cambia(prima.lista); setPrima(null); }}>Annulla</button></p>}
        <p className="macro">Per toglierne molti insieme usa «Seleziona più alimenti».</p>
      </>)}
    </fieldset>
  );
}
