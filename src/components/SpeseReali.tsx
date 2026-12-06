"use client";
import { useState } from "react";
import { MAX_PREZZI, aggiungiPrezzi, prezzoDaRiga, type PrezzoReale } from "@/lib/spese-reali";
import { formattaEuro } from "@/lib/spesa";

/** Prezzi veri letti da scontrini: elenco, aggiunta a mano e rimozione. */
export default function SpeseReali({ prezzi, cambia, nome }: { prezzi: PrezzoReale[]; cambia: (v: PrezzoReale[]) => void; nome: string }) {
  const [prodotto, setProdotto] = useState("");
  const [euro, setEuro] = useState("");
  const [msg, setMsg] = useState("");
  function aggiungi() {
    const p = prezzoDaRiga({ nome: prodotto, quantita: 1, unita: "kg", importo: Number(euro.replace(",", ".")) });
    const nuova = p ? aggiungiPrezzi(prezzi, [p]) : null;
    if (!nuova) { setMsg(p ? `Al massimo ${MAX_PREZZI} prezzi.` : "Scrivi il prodotto e un prezzo al chilo (o al litro) valido."); return; }
    cambia(nuova); setProdotto(""); setEuro(""); setMsg("");
  }
  return (
    <div>
      <p className="macro">Prezzi veri dei prodotti che compri, letti dai tuoi scontrini: servono a calcolare il costo reale dei piani di tutta la famiglia (ne conserviamo solo il prezzo al chilo, non lo scontrino).</p>
      {prezzi.length > 0 && (
        <>
          <ul style={{ listStyle: "none", padding: 0, display: "flex", flexWrap: "wrap", gap: 6 }}>
            {[...prezzi].sort((a, b) => a.nome.localeCompare(b.nome, "it")).map((p) => (
              <li key={p.id}><span className="spunta" style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
                {p.nome}: {formattaEuro(p.prezzoKg)}/kg
                <button type="button" className="sec pic" aria-label={`Togli il prezzo di ${p.nome}`} onClick={() => cambia(prezzi.filter((x) => x.id !== p.id))}>Togli</button>
              </span></li>
            ))}
          </ul>
          <button type="button" className="sec pic" onClick={() => cambia([])}>Togli tutti i prezzi di {nome}</button>
        </>
      )}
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
