"use client";
import { useMemo, useState } from "react";
import { MAX_PREZZI, aggiungiPrezzi, prezzoDaRiga, type PrezzoReale } from "@/lib/spese-reali";
import { formattaEuro } from "@/lib/spesa";
import { PASSO_ELENCO, cercaIn, pagina, perNome } from "@/lib/elenchi";
import BarraElenco from "./BarraElenco";

type Ordine = "az" | "caro" | "economico";

/** Prezzi veri letti da scontrini: elenco che si cerca e si ordina, con correzione del prezzo, aggiunta a mano e rimozione. */
export default function SpeseReali({ prezzi, cambia, nome }: { prezzi: PrezzoReale[]; cambia: (v: PrezzoReale[]) => void; nome: string }) {
  const [prodotto, setProdotto] = useState("");
  const [euro, setEuro] = useState("");
  const [msg, setMsg] = useState("");
  const [ricerca, setRicerca] = useState("");
  const [ordine, setOrdine] = useState<Ordine>("az");
  const [mostrati, setMostrati] = useState(PASSO_ELENCO);
  const [inModifica, setInModifica] = useState<{ id: string; valore: string } | null>(null);
  const [conferma, setConferma] = useState(false);

  function aggiungi() {
    const p = prezzoDaRiga({ nome: prodotto, quantita: 1, unita: "kg", importo: Number(euro.replace(",", ".")) });
    const nuova = p ? aggiungiPrezzi(prezzi, [p]) : null;
    if (!nuova) { setMsg(p ? `Al massimo ${MAX_PREZZI} prezzi.` : "Scrivi il prodotto e un prezzo al chilo (o al litro) valido."); return; }
    cambia(nuova); setProdotto(""); setEuro(""); setMsg("");
  }
  function salva(p: PrezzoReale) {
    const n = prezzoDaRiga({ nome: p.nome, quantita: 1, unita: "kg", importo: Number((inModifica?.valore ?? "").replace(",", ".")) });
    if (!n) { setMsg("Scrivi un prezzo valido (maggiore di zero)."); return; }
    cambia(prezzi.map((x) => (x.id === p.id ? { ...x, prezzoKg: n.prezzoKg } : x))); setInModifica(null); setMsg("");
  }
  const visibili = useMemo(() => {
    const l = cercaIn(prezzi, ricerca, (p) => p.nome);
    return [...l].sort(ordine === "az" ? perNome((p) => p.nome) : ordine === "caro" ? (a, b) => b.prezzoKg - a.prezzoKg : (a, b) => a.prezzoKg - b.prezzoKg);
  }, [prezzi, ricerca, ordine]);
  const { voci, altre } = pagina(visibili, mostrati);

  return (
    <div id="elenco-prezzi">
      <p className="macro">Prezzi veri dei prodotti che compri, letti dai tuoi scontrini: servono a calcolare il costo reale dei piani di tutta la famiglia (ne conserviamo solo il prezzo al chilo, non lo scontrino).</p>
      {prezzi.length === 0 ? <p className="macro">Nessun prezzo ancora: carica uno scontrino qui sopra o aggiungine uno a mano qui sotto.</p> : (<>
        <BarraElenco ricerca={ricerca} cambia={(v) => { setRicerca(v); setMostrati(PASSO_ELENCO); }} mostrate={visibili.length} totale={prezzi.length} etichetta="prezzi" />
        <div className="riga">
          <label>Ordine <select value={ordine} onChange={(e) => setOrdine(e.target.value as Ordine)}>
            <option value="az">Dalla A alla Z</option><option value="caro">Dal più caro</option><option value="economico">Dal più economico</option></select></label>
        </div>
        <ul style={{ listStyle: "none", padding: 0 }}>
          {voci.map((p) => (
            <li key={p.id} style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center", padding: "4px 0" }}>
              <b>{p.nome}</b>
              {inModifica?.id === p.id ? (<>
                <input aria-label={`Nuovo prezzo di ${p.nome} al chilo`} inputMode="decimal" style={{ width: 90 }} value={inModifica.valore} autoFocus
                  onChange={(e) => setInModifica({ id: p.id, valore: e.target.value })} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); salva(p); } if (e.key === "Escape") setInModifica(null); }} /> € al chilo
                <button type="button" className="sec pic" onClick={() => salva(p)}>Salva</button>
                <button type="button" className="sec pic" onClick={() => { setInModifica(null); setMsg(""); }}>Annulla</button>
              </>) : (<>
                <span>{formattaEuro(p.prezzoKg)} al chilo</span>
                <button type="button" className="sec pic" onClick={() => setInModifica({ id: p.id, valore: String(p.prezzoKg).replace(".", ",") })}>Cambia prezzo</button>
                <button type="button" className="sec pic" aria-label={`Togli il prezzo di ${p.nome}`} onClick={() => cambia(prezzi.filter((x) => x.id !== p.id))}>Togli</button>
              </>)}
            </li>
          ))}
        </ul>
        {altre > 0 && <button type="button" className="sec" onClick={() => setMostrati((n) => n + PASSO_ELENCO)}>Mostra altri {Math.min(altre, PASSO_ELENCO)} (ne restano {altre})</button>}
        {conferma
          ? <p className="macro">Togliere tutti i {prezzi.length} prezzi di {nome}? <button type="button" className="sec pic" onClick={() => { cambia([]); setConferma(false); }}>Sì, togli tutti</button> <button type="button" className="sec pic" onClick={() => setConferma(false)}>Annulla</button></p>
          : <button type="button" className="sec pic" onClick={() => setConferma(true)}>Togli tutti i prezzi di {nome}</button>}
      </>)}
      <form className="riga" style={{ alignItems: "flex-end" }} onSubmit={(e) => { e.preventDefault(); aggiungi(); }}>
        <label style={{ flex: "2 1 160px" }}>Prodotto
          <input value={prodotto} maxLength={60} placeholder="es. petto di pollo" onChange={(e) => setProdotto(e.target.value)} /></label>
        <label style={{ flex: "1 1 100px" }}>€ al chilo (o litro)
          <input inputMode="decimal" value={euro} placeholder="es. 9,50" onChange={(e) => setEuro(e.target.value)} /></label>
        <button className="sec" style={{ marginBottom: 6 }}>Aggiungi</button>
      </form>
      {msg && <p className="avviso attenzione" role="alert">{msg}</p>}
    </div>
  );
}
