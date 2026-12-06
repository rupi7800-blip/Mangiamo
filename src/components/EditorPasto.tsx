"use client";
import { useState } from "react";
import { TIPI_PASTO } from "@/lib/schema";
import { LIMITI, kcalDaMacro, validaPasto, type CampiPasto, type Pasto } from "@/lib/pasto-utente";

const numero = (t: string) => { const n = Number(t.trim().replace(",", ".")); return t.trim() !== "" && Number.isFinite(n) ? n : 0; };

/**
 * Modulo per scrivere o modificare un pasto: nome, ingredienti, valori nutrizionali, tempo, costo e come si prepara.
 * Le calorie si calcolano dai macro. Con `tipoModificabile` si sceglie anche il tipo (pasto nuovo).
 */
export default function EditorPasto({ iniziale, nuovo, tipoModificabile, salva, annulla, togli, titolo, etichetta }: {
  iniziale: CampiPasto; nuovo: boolean; tipoModificabile: boolean; titolo?: string; etichetta?: string;
  salva: (p: Pasto) => void; annulla: () => void; togli?: () => void;
}) {
  const [c, setC] = useState<CampiPasto>(iniziale);
  const [errori, setErrori] = useState<ReturnType<typeof validaPasto>["errori"]>({});
  const [provato, setProvato] = useState(false);
  const agg = <K extends keyof CampiPasto>(k: K, v: CampiPasto[K]) => {
    const nuovoC = { ...c, [k]: v };
    setC(nuovoC);
    if (provato) setErrori(validaPasto(nuovoC).errori); // dopo il primo tentativo, gli errori si aggiornano mentre scrivi
  };
  const ing = (i: number, k: "nome" | "grammi", v: string) => agg("ingredienti", c.ingredienti.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const kcal = kcalDaMacro(numero(c.proteine), numero(c.carboidrati), numero(c.grassi));

  function conferma(e: React.FormEvent) {
    e.preventDefault();
    const r = validaPasto(c);
    setProvato(true); setErrori(r.errori);
    if (r.pasto) salva(r.pasto);
  }
  const Err = ({ k }: { k: keyof typeof errori }) => (errori[k] ? <span className="errore" role="alert">{errori[k]}</span> : null);

  return (
    <form className="editor" onSubmit={conferma} noValidate>
      <b>{titolo ?? (nuovo ? "Nuovo pasto" : "Modifica il pasto")}</b>
      {tipoModificabile && (
        <label>Tipo di pasto
          <select value={c.tipo} onChange={(e) => agg("tipo", e.target.value)}>{TIPI_PASTO.map((t) => <option key={t}>{t}</option>)}</select>
          <Err k="tipo" />
        </label>
      )}
      <label>Nome del pasto
        <input value={c.nome} maxLength={LIMITI.nome} onChange={(e) => agg("nome", e.target.value)} placeholder="es. Pasta e ceci" autoFocus />
        <Err k="nome" />
      </label>

      <fieldset><legend>Ingredienti</legend>
        {c.ingredienti.map((x, i) => (
          <div className="riga ing" key={i}>
            <label style={{ flex: "3 1 130px" }}>Ingrediente
              <input value={x.nome} maxLength={LIMITI.ingrediente} onChange={(e) => ing(i, "nome", e.target.value)} placeholder="es. ceci" /></label>
            <label style={{ flex: "1 1 80px" }}>Grammi
              <input value={x.grammi} inputMode="decimal" onChange={(e) => ing(i, "grammi", e.target.value)} placeholder="es. 120" /></label>
            <button type="button" className="sec pic" aria-label={`Togli ingrediente ${i + 1}`} disabled={c.ingredienti.length < 2}
              onClick={() => agg("ingredienti", c.ingredienti.filter((_, j) => j !== i))}>Togli</button>
          </div>
        ))}
        <Err k="ingredienti" />
        <div><button type="button" className="sec pic" disabled={c.ingredienti.length >= LIMITI.ingredienti}
          onClick={() => agg("ingredienti", [...c.ingredienti, { nome: "", grammi: "" }])}>Aggiungi ingrediente</button></div>
      </fieldset>

      <fieldset><legend>Valori del pasto</legend>
        <div className="riga">
          {([["proteine", "Proteine (g)"], ["carboidrati", "Carboidrati (g)"], ["grassi", "Grassi (g)"]] as const).map(([k, et]) => (
            <label key={k} style={{ flex: "1 1 90px" }}>{et}
              <input value={c[k]} inputMode="decimal" onChange={(e) => agg(k, e.target.value)} /><Err k={k} /></label>
          ))}
        </div>
        <p className="macro" aria-live="polite">Calorie: <b>{kcal} kcal</b> (calcolate da proteine, carboidrati e grassi)</p>
        <div className="riga">
          <label style={{ flex: "1 1 110px" }}>Minuti di preparazione
            <input value={c.minuti} inputMode="numeric" onChange={(e) => agg("minuti", e.target.value)} /><Err k="minuti" /></label>
          <label style={{ flex: "1 1 110px" }}>Costo stimato (€)
            <input value={c.costoEuro} inputMode="decimal" onChange={(e) => agg("costoEuro", e.target.value)} /><Err k="costoEuro" /></label>
        </div>
      </fieldset>

      <label>Note (facoltative)
        <textarea rows={2} value={c.procedimento} maxLength={LIMITI.procedimento} onChange={(e) => agg("procedimento", e.target.value)}
          placeholder="es. senza sale, porzione piccola" />
        <Err k="procedimento" />
      </label>

      <div className="riga">
        <button>{etichetta ?? (nuovo ? "Aggiungi al piano" : "Salva modifiche")}</button>
        <button type="button" className="sec" onClick={annulla}>Annulla</button>
        {togli && <button type="button" className="sec" onClick={togli}>Togli questo pasto</button>}
      </div>
    </form>
  );
}
