"use client";
import { useState } from "react";
import type { ReactNode } from "react";
import type { VoceSpesa } from "@/lib/spesa";
import { cercaIn } from "@/lib/elenchi";
import BarraElenco from "./BarraElenco";
import {
  MAX_NOME_PRODOTTO, MAX_PRODOTTI, UNITA, aggiungiProdotto, descriviProdotto, preparaProdotto, testoSpesa, type ProdottoSpesa,
} from "@/lib/prodotti";

export type PersonaProdotti = { id: string; nome: string; prodotti: ProdottoSpesa[] };

/**
 * Lista della spesa: ingredienti del piano (se c'è) più i prodotti aggiunti a mano.
 * Con `famiglia` mostra i prodotti di tutti; si aggiunge sempre alla persona attiva.
 */
export default function ListaSpesa({ voci, titoloVoci, costo, totaleTesto, persone, attivoId, famiglia, cambia, presi, setPresi, senzaProdotti }: {
  voci: VoceSpesa[]; titoloVoci: string; costo?: ReactNode; totaleTesto?: string; persone: PersonaProdotti[]; attivoId: string; famiglia: boolean;
  cambia: (personaId: string, prodotti: ProdottoSpesa[]) => void;
  presi: string[]; setPresi: (v: string[]) => void;
  /** Mostra solo gli ingredienti del piano: i prodotti dell'utente stanno solo nella sezione «I tuoi prodotti». */
  senzaProdotti?: boolean;
}) {
  const [nome, setNome] = useState("");
  const [quantita, setQuantita] = useState("");
  const [unita, setUnita] = useState("");
  const [msg, setMsg] = useState("");
  const [copiato, setCopiato] = useState(false);
  const [ricerca, setRicerca] = useState("");

  const visibili = famiglia ? persone : persone.filter((p) => p.id === attivoId);
  const tutti = senzaProdotti ? [] : visibili.flatMap((p) => p.prodotti.map((x) => ({ ...x, di: p })));
  const attivo = persone.find((p) => p.id === attivoId);

  function aggiungi(e: React.FormEvent) {
    e.preventDefault();
    if (!attivo) return;
    const p = preparaProdotto(nome, quantita, unita);
    if (!p) { setMsg(nome.trim() ? "La quantità deve essere un numero maggiore di zero." : "Scrivi il nome del prodotto."); return; }
    const nuova = aggiungiProdotto(attivo.prodotti, p);
    if (!nuova) { setMsg(`La lista è piena: al massimo ${MAX_PRODOTTI} prodotti per persona.`); return; }
    cambia(attivo.id, nuova);
    setNome(""); setQuantita(""); setUnita(""); setMsg("");
  }
  const sposta = (di: PersonaProdotti, id: string, f: (p: ProdottoSpesa) => ProdottoSpesa | null) =>
    cambia(di.id, di.prodotti.flatMap((p) => (p.id === id ? (f(p) ? [f(p) as ProdottoSpesa] : []) : [p])));
  const presiCount = tutti.filter((p) => p.preso).length;
  const vociF = cercaIn(voci, ricerca, (v) => v.nome), tuttiF = cercaIn(tutti, ricerca, (p) => p.nome);
  const totaleVoci = voci.length + tutti.length, trovate = vociF.length + tuttiF.length;

  return (
    <div className="scheda spesa">
      {costo}
      {totaleVoci > 0 && <BarraElenco ricerca={ricerca} cambia={setRicerca} mostrate={trovate} totale={totaleVoci} etichetta="voci della lista" segnaposto="es. pasta" soglia={10} />}
      {voci.length > 0 && (<>
        <h4 style={{ margin: "0 0 4px" }}>{titoloVoci}</h4>
        <ul className="compatto">{vociF.map((v) => (
          <li key={v.nome} className={presi.includes(v.nome) ? "fatto" : ""}>
            <label className="spunta" style={{ border: 0, background: "none" }}>
              <input type="checkbox" checked={presi.includes(v.nome)}
                onChange={() => setPresi(presi.includes(v.nome) ? presi.filter((x) => x !== v.nome) : [...presi, v.nome])} />
              {v.nome}: {v.grammi} g {v.giaDisponibile && <em>(già in casa)</em>}
            </label>
          </li>
        ))}</ul>
      </>)}

      {!senzaProdotti && (<>
      <h4 style={{ margin: "12px 0 4px" }}>{famiglia ? "Prodotti aggiunti dalla famiglia" : "I tuoi prodotti"} ({tutti.length}{presiCount ? `, ${presiCount} già presi` : ""})</h4>
      {tutti.length === 0
        ? <p className="macro">Nessun prodotto aggiunto: scrivi qui sotto quello che ti serve (caffè, detersivo, latte 1,5 l…).</p>
        : <ul className="compatto">{tuttiF.map((p) => (
          <li key={p.id} className={p.preso ? "fatto" : ""}>
            <label className="spunta" style={{ border: 0, background: "none" }}>
              <input type="checkbox" checked={!!p.preso} onChange={() => sposta(p.di, p.id, (x) => ({ ...x, preso: !x.preso }))} />
              {descriviProdotto(p)} {famiglia && persone.length > 1 && <em>({p.di.nome})</em>}
            </label>
            <button type="button" className="sec pic" aria-label={`Togli ${p.nome}`} onClick={() => sposta(p.di, p.id, () => null)}>Togli</button>
          </li>
        ))}</ul>}

      <form onSubmit={aggiungi} className="riga" style={{ alignItems: "flex-end", marginTop: 8 }}>
        <label style={{ flex: "2 1 160px" }}>Prodotto
          <input value={nome} maxLength={MAX_NOME_PRODOTTO} placeholder="es. caffè" onChange={(e) => setNome(e.target.value)} /></label>
        <label style={{ flex: "1 1 80px" }}>Quantità (facoltativa)
          <input value={quantita} inputMode="decimal" placeholder="es. 1,5" onChange={(e) => setQuantita(e.target.value)} /></label>
        <label style={{ flex: "1 1 80px" }}>Unità
          <select value={unita} onChange={(e) => setUnita(e.target.value)} disabled={!quantita.trim()}>
            <option value="">nessuna</option>{UNITA.map((u) => <option key={u} value={u}>{u}</option>)}
          </select></label>
        <button className="sec" style={{ marginBottom: 6 }} disabled={!attivo}>
          {famiglia && attivo ? `Aggiungi a ${attivo.nome}` : "Aggiungi"}
        </button>
      </form>
      {msg && <p className="avviso attenzione" role="alert">{msg}</p>}

      </>)}

      <div className="riga" style={{ marginTop: 10 }}>
        <button type="button" className="sec" onClick={async () => {
          try { await navigator.clipboard.writeText(testoSpesa(voci, tutti, totaleTesto)); setCopiato(true); } catch { setCopiato(false); }
        }}>{copiato ? "Copiato" : "Copia"}</button>
        <button type="button" className="sec" onClick={() => window.print()}>Stampa</button>
        {presiCount > 0 && (
          <button type="button" className="sec" onClick={() => {
            for (const p of visibili) { if (p.prodotti.some((x) => x.preso)) cambia(p.id, p.prodotti.filter((x) => !x.preso)); }
          }}>Togli i prodotti già presi ({presiCount})</button>
        )}
      </div>
    </div>
  );
}
