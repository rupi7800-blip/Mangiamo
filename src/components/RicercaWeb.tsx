"use client";
import { useState } from "react";
import { FONTI, MAX_RICERCA, type Esito, type FonteId, type Risultato, type Prodotto } from "@/lib/ricerca";
import type { stagionalita } from "@/lib/ricerca";

type Risposta = { domanda: string; esiti: Esito[]; stagione: ReturnType<typeof stagionalita> };

const n1 = (v?: number) => (v === undefined ? "–" : String(v).replace(".", ","));
const riga = (p: Prodotto) => {
  const x = p.per100g;
  return `Per 100 g: ${n1(x.kcal)} kcal · proteine ${n1(x.proteine)} g · carboidrati ${n1(x.carboidrati)} g (zuccheri ${n1(x.zuccheri)}) · grassi ${n1(x.grassi)} g · fibre ${n1(x.fibre)} g · sale ${n1(x.sale)} g`;
};

/**
 * Ricerca su siti e banche dati gratuiti di cucina e alimentazione: prodotti e valori nutrizionali, ricette, schede.
 * Dice anche se frutta e verdura sono di stagione, e permette di aggiungerli alla lista della spesa o all'archivio.
 */
export default function RicercaWeb({ diStagione, aggiungiProdotto, aggiungiAlimento }: {
  /** Frutta e verdura di stagione adesso, da cercare con un tocco. */
  diStagione: string[];
  aggiungiProdotto: (nome: string) => string;
  aggiungiAlimento: (nome: string, stagioni: string[]) => string;
}) {
  const [q, setQ] = useState("");
  const [fonti, setFonti] = useState<FonteId[]>(FONTI.map((f) => f.id));
  const [lavoro, setLavoro] = useState(false);
  const [r, setR] = useState<Risposta | null>(null);
  const [errore, setErrore] = useState("");
  const [msg, setMsg] = useState("");

  async function vai(testo: string) {
    const t = testo.trim();
    if (t.length < 2) { setErrore("Scrivi cosa cercare (almeno 2 lettere)."); return; }
    if (!fonti.length) { setErrore("Scegli almeno un sito."); return; }
    setQ(t); setLavoro(true); setErrore(""); setMsg("");
    try {
      const res = await fetch("/api/cerca", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ q: t, fonti }) });
      const dati = await res.json();
      if (!res.ok) { setErrore(dati.errore || "Ricerca non riuscita."); setR(null); }
      else setR(dati as Risposta);
    } catch { setErrore("Connessione non riuscita."); setR(null); }
    setLavoro(false);
  }
  const nomeFonte = (id: FonteId) => FONTI.find((f) => f.id === id);
  const st = r?.stagione;

  return (
    <div>
      <p className="macro">Cerca alimenti, ricette e informazioni su siti e banche dati gratuiti: {FONTI.map((f) => f.sito).join(", ")}. Parte solo la parola che scrivi, nessun tuo dato.</p>
      <form className="riga" style={{ alignItems: "flex-end" }} onSubmit={(e) => { e.preventDefault(); vai(q); }}>
        <label style={{ flex: "3 1 220px" }}>Cosa cerchi
          <input value={q} maxLength={MAX_RICERCA} placeholder="es. ceci, carciofi, zuppa di verdure" onChange={(e) => setQ(e.target.value)} /></label>
        <button disabled={lavoro} style={{ marginBottom: 6 }}>{lavoro ? "Cerco…" : "Cerca"}</button>
      </form>
      <div className="riga" role="group" aria-label="Dove cercare">
        {FONTI.map((f) => (
          <label className="spunta" key={f.id}>
            <input type="checkbox" checked={fonti.includes(f.id)} onChange={() => setFonti(fonti.includes(f.id) ? fonti.filter((x) => x !== f.id) : [...fonti, f.id])} />{f.nome}
          </label>
        ))}
      </div>
      {diStagione.length > 0 && (
        <>
          <p className="macro">Di stagione adesso: tocca per cercare</p>
          <div className="riga">{diStagione.slice(0, 14).map((s) => <button key={s} type="button" className="sec pic" onClick={() => vai(s)}>{s}</button>)}</div>
        </>
      )}
      {errore && <p className="avviso attenzione" role="alert">{errore}</p>}
      {msg && <p className="macro" role="status">{msg}</p>}

      {r && (
        <div aria-live="polite">
          {st && (
            <div className={`avviso ${st.adesso ? "info" : "attenzione"}`}>
              <b>{st.nome}</b>: {st.adesso ? "è di stagione adesso" : "adesso è fuori stagione"} (di stagione in {st.stagioni.join(", ")}).{" "}
              <button type="button" className="sec pic" onClick={() => setMsg(aggiungiAlimento(r.domanda, st.stagioni))}>Aggiungi all'archivio con queste stagioni</button>
            </div>
          )}
          {r.esiti.map((e) => (
            <div key={e.fonte}>
              <h4 style={{ margin: "12px 0 4px" }}>{nomeFonte(e.fonte)?.nome} <span className="macro">({nomeFonte(e.fonte)?.sito})</span></h4>
              {e.errore && <p className="avviso attenzione" role="alert">{e.errore}</p>}
              {!e.errore && e.risultati.length === 0 && <p className="macro">Nessun risultato.{e.fonte === "ricette" ? " Le ricette sono in inglese: prova con il nome di un ingrediente (pollo, riso, uova…)." : ""}</p>}
              {e.risultati.map((x, i) => <Scheda key={`${e.fonte}${i}`} x={x} aggiungiProdotto={(n) => setMsg(aggiungiProdotto(n))} aggiungiAlimento={(n) => setMsg(aggiungiAlimento(n, st?.stagioni ?? []))} />)}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function Scheda({ x, aggiungiProdotto, aggiungiAlimento }: { x: Risultato; aggiungiProdotto: (n: string) => void; aggiungiAlimento: (n: string) => void }) {
  return (
    <div className="scheda" style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
      {/* Niente immagini dai siti esterni: così il tuo dispositivo non contatta nessuno oltre all'app. */}
      <div style={{ minWidth: 0 }}>
        <b>{x.titolo}</b>
        {x.tipo === "prodotto" && (<>
          {(x.marca || x.quantita) && <div className="macro">{[x.marca, x.quantita].filter(Boolean).join(" · ")}</div>}
          <div className="macro">{riga(x)}{x.nutriscore && <> · Nutri-Score <b>{x.nutriscore}</b></>}</div>
        </>)}
        {x.tipo === "ricetta" && (<>
          <div className="macro">{[x.categoria, x.origine].filter(Boolean).join(" · ")}</div>
          {x.ingredienti.length > 0 && <div className="macro">Ingredienti: {x.ingredienti.join(", ")}</div>}
        </>)}
        {x.tipo === "scheda" && <div className="macro">{x.testo}</div>}
        <div className="riga" style={{ marginTop: 6 }}>
          <a href={x.url} target="_blank" rel="noopener noreferrer">Apri su {x.fonte}</a>
          {x.tipo === "prodotto" && <button type="button" className="sec pic" onClick={() => aggiungiProdotto(x.marca ? `${x.titolo} (${x.marca})` : x.titolo)}>Aggiungi alla lista della spesa</button>}
          {x.tipo === "scheda" && <button type="button" className="sec pic" onClick={() => aggiungiAlimento(x.titolo)}>Aggiungi all'archivio alimenti</button>}
        </div>
      </div>
    </div>
  );
}
