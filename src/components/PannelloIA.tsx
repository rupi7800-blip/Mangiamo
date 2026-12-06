"use client";
import { MODELLI_DISPONIBILI, nomeModello, type Compito, type Consumo, type Scelte } from "@/lib/modelli";

export type Registro = Record<string, Consumo>; // chiave "compito|modello"

const COMPITI: { id: Compito; titolo: string; aiuto: string }[] = [
  { id: "estrazione", titolo: "Lettura degli alimenti", aiuto: "Trasforma una frase o un file caricato in elenco di ingredienti, prodotti, alimenti e piani d'esempio." },
  { id: "piano", titolo: "Piani e cambio pasto", aiuto: "Crea il piano e sostituisce un singolo pasto." },
  { id: "revisione", titolo: "Revisione finale", aiuto: "Solo per più condizioni di salute o insufficienza renale." },
];
const PREDEFINITI: Record<Compito, string> = { estrazione: "claude-haiku-5-5", piano: "claude-sonnet-5-5", revisione: "claude-opus-5-5" };

export default function PannelloIA({ scelte, cambia, registro, azzera }: {
  scelte: Scelte; cambia: (s: Scelte) => void; registro: Registro; azzera: () => void;
}) {
  const righe = Object.entries(registro).map(([k, v]) => {
    const [compito, modello] = k.split("|");
    return { compito: COMPITI.find((c) => c.id === compito)?.titolo ?? compito, modello: nomeModello(modello), ...v };
  });
  const totale = righe.reduce((a, r) => ({ input: a.input + r.input, output: a.output + r.output }), { input: 0, output: 0 });
  const n = (x: number) => x.toLocaleString("it-IT");

  return (
    <>
    <fieldset><legend>Come elaborare i piani</legend>
      <div className="chips" role="radiogroup" aria-label="Come elaborare i piani">
        <label className="spunta"><input type="radio" name="motore" checked={!scelte.interno} onChange={() => cambia({ ...scelte, interno: false })} />Con l'IA</label>
        <label className="spunta"><input type="radio" name="motore" checked={scelte.interno === true} onChange={() => cambia({ ...scelte, interno: true })} />Solo software interno (senza IA)</label>
      </div>
      <p className="macro">
        {scelte.interno
          ? "L'IA è spenta: i piani li compone il software dell'app, con le tue liste, i tuoi file, le tue regole e un archivio di alimenti con i valori nutrizionali. Non serve la chiave, non si spende nulla e funziona anche senza rete. Le quantità sono calcolate, le ricette non ci sono."
          : "I piani li compone l'IA con la tua chiave Anthropic, tenendo conto dei tuoi dati. Passa al software interno per non usare l'IA e non spendere token."}
        {" "}La lettura di scontrini in immagine o PDF richiede comunque l'IA.
      </p>
    </fieldset>
    <fieldset><legend>Modelli e consumi</legend>
      <p className="macro">Scegli quale modello di intelligenza artificiale usare per ogni compito. I più accurati costano di più: i prezzi sono nel tuo account Anthropic.</p>
      {COMPITI.map((c) => (
        <label key={c.id}>{c.titolo}
          <select value={scelte[c.id] ?? PREDEFINITI[c.id]} onChange={(e) => cambia({ ...scelte, [c.id]: e.target.value })}>
            {MODELLI_DISPONIBILI.map((m) => <option key={m.id} value={m.id}>{m.nome}: {m.nota}</option>)}
            {c.id === "revisione" && <option value="off">Nessuna revisione</option>}
          </select>
          <span className="macro">{c.aiuto}</span>
        </label>
      ))}
      <h4 style={{ margin: "12px 0 4px" }}>Consumi su questo dispositivo</h4>
      {righe.length === 0
        ? <p className="macro">Ancora nessun consumo: compare dopo la prima richiesta all'IA.</p>
        : (
          <div style={{ overflowX: "auto" }}>
            <table className="consumi">
              <thead><tr><th>Compito</th><th>Modello</th><th>Ingresso</th><th>Uscita</th></tr></thead>
              <tbody>
                {righe.map((r, i) => <tr key={i}><td>{r.compito}</td><td>{r.modello}</td><td>{n(r.input)}</td><td>{n(r.output)}</td></tr>)}
                <tr><th colSpan={2}>Totale (token)</th><th>{n(totale.input)}</th><th>{n(totale.output)}</th></tr>
              </tbody>
            </table>
          </div>
        )}
      {righe.length > 0 && <button type="button" className="sec pic" onClick={azzera}>Azzera i consumi</button>}
    </fieldset>
    </>
  );
}
