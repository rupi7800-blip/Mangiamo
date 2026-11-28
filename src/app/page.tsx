"use client";
import { useEffect, useState } from "react";
import { ALIMENTAZIONI, ATTIVITA, OBIETTIVI, PATOLOGIE, TIPI_PASTO } from "@/lib/schema";
import type { Avviso } from "@/lib/bilancio";
import type { VoceSpesa } from "@/lib/spesa";
import type { Piano } from "@/lib/schema";

type Esito = {
  obiettivo: { kcal: number; proteineG: number; carboidratiG: number; grassiG: number };
  calorieAutomatiche: boolean; piano: Piano; avvisi: Avviso[]; spesa: VoceSpesa[]; nota: string;
};

const lista = (s: string) => s.split(",").map((x) => x.trim()).filter(Boolean);

function Scelta({ nome, opzioni }: { nome: string; opzioni: readonly string[] }) {
  return <select name={nome}>{opzioni.map((o) => <option key={o}>{o}</option>)}</select>;
}

function Spunte({ voci, scelte, cambia }: { voci: readonly string[]; scelte: string[]; cambia: (v: string[]) => void }) {
  return <div className="riga">{voci.map((v) => (
    <label className="spunta" key={v}>
      <input type="checkbox" checked={scelte.includes(v)}
        onChange={() => cambia(scelte.includes(v) ? scelte.filter((x) => x !== v) : [...scelte, v])} />{v}
    </label>
  ))}</div>;
}

const CHIAVE = "mangiamo-chiave-ia";
const leggi = () => { try { return localStorage.getItem(CHIAVE) ?? ""; } catch { return ""; } };
const scrivi = (v: string) => { try { v ? localStorage.setItem(CHIAVE, v) : localStorage.removeItem(CHIAVE); } catch {} };

export default function Pagina() {
  const [chiave, setChiave] = useState("");
  const [ricorda, setRicorda] = useState(true);
  useEffect(() => { const k = leggi(); if (k) setChiave(k); }, []);
  const intestazioni = (): Record<string, string> => (chiave.trim() ? { "x-chiave-ia": chiave.trim() } : {});
  const [patologie, setPatologie] = useState<string[]>([]);
  const [pasti, setPasti] = useState<string[]>(["colazione", "pranzo", "cena"]);
  const [caricamento, setCaricamento] = useState(false);
  const [inSostituzione, setInSostituzione] = useState<string | null>(null);
  const [richiesta, setRichiesta] = useState<any>(null);
  const [esito, setEsito] = useState<Esito | null>(null);
  const [errore, setErrore] = useState("");
  const [vista, setVista] = useState<"piano" | "spesa">("piano");
  const [presi, setPresi] = useState<string[]>([]);

  async function invia(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const n = (k: string) => (f.get(k) ? Number(f.get(k)) : undefined);
    const frequenze = lista(String(f.get("frequenze") || "")).map((s) => {
      const [alimento, volte] = s.split(":");
      return { alimento: alimento.trim(), volteSettimana: Number(volte) || 1 };
    });
    const corpo = {
      profilo: {
        sesso: f.get("sesso"), eta: n("eta"), pesoKg: n("peso"), altezzaCm: n("altezza"),
        attivita: f.get("attivita"), obiettivo: f.get("obiettivo"),
      },
      alimentazione: f.get("alimentazione"), patologie, esigenze: f.get("esigenze") || undefined,
      kcalManuali: n("kcal"), ingredienti: lista(String(f.get("ingredienti") || "")),
      giorni: n("giorni") ?? 7, pastiPerGiorno: pasti, minutiPerPasto: n("minuti") ?? 30,
      budgetSettimanaleEuro: n("budget"), frequenze,
    };
    if (!chiave.trim()) { setErrore("Inserisci prima la tua chiave IA."); return; }
    scrivi(ricorda ? chiave.trim() : "");
    setCaricamento(true); setErrore(""); setEsito(null); setPresi([]);
    try {
      const res = await fetch("/api/piano", { method: "POST", headers: intestazioni(), body: JSON.stringify(corpo) });
      const dati = await res.json();
      if (res.ok) { setRichiesta(corpo); setEsito(dati); setVista("piano"); }
      else setErrore(dati.errore || "Errore");
    } catch { setErrore("Connessione non riuscita."); }
    setCaricamento(false);
  }

  async function cambiaPasto(giorno: number, pasto: number) {
    if (!esito) return;
    setInSostituzione(`${giorno}-${pasto}`); setErrore("");
    try {
      const res = await fetch("/api/sostituisci", {
        method: "POST", headers: intestazioni(), body: JSON.stringify({ richiesta, piano: esito.piano, giorno, pasto }),
      });
      const dati = await res.json();
      if (res.ok) setEsito({ ...esito, piano: dati.piano, avvisi: dati.avvisi, spesa: dati.spesa });
      else setErrore(dati.errore || "Errore");
    } catch { setErrore("Connessione non riuscita."); }
    setInSostituzione(null);
  }

  const copiaSpesa = () => esito &&
    navigator.clipboard?.writeText(esito.spesa.filter((v) => !v.giaDisponibile).map((v) => `${v.nome}: ${v.grammi} g`).join("\n"));

  return (
    <main>
      <h1>Mangiamo</h1>
      <p>Piano alimentare personalizzato: lo prepara l'intelligenza artificiale, lo controlla il sistema.</p>
      <form onSubmit={invia}>
        <fieldset><legend>Chiave IA</legend>
          <label>La tua chiave API Anthropic
            <input type="password" autoComplete="off" value={chiave} onChange={(e) => setChiave(e.target.value)} placeholder="sk-ant-…" />
          </label>
          <label className="spunta"><input type="checkbox" checked={ricorda} onChange={() => setRicorda(!ricorda)} />Ricordala su questo dispositivo</label>
          <p className="macro">La chiave resta nel tuo browser e viene inviata solo per creare il piano. Non viene salvata sul server.
            Puoi crearla su console.anthropic.com.</p>
        </fieldset>
        <fieldset><legend>Profilo</legend>
          <div className="riga">
            <label>Sesso <Scelta nome="sesso" opzioni={["uomo", "donna"]} /></label>
            <label>Età <input name="eta" type="number" inputMode="numeric" required defaultValue={40} /></label>
            <label>Peso (kg) <input name="peso" type="number" step="0.1" inputMode="decimal" required defaultValue={75} /></label>
            <label>Altezza (cm) <input name="altezza" type="number" inputMode="numeric" required defaultValue={175} /></label>
          </div>
          <div className="riga">
            <label>Attività <Scelta nome="attivita" opzioni={ATTIVITA} /></label>
            <label>Obiettivo <Scelta nome="obiettivo" opzioni={OBIETTIVI} /></label>
          </div>
          <label>Calorie decise da te (vuoto = calcolo automatico) <input name="kcal" type="number" inputMode="numeric" /></label>
        </fieldset>
        <fieldset><legend>Alimentazione</legend>
          <label>Tipo <Scelta nome="alimentazione" opzioni={ALIMENTAZIONI} /></label>
          <p className="macro">Condizioni di salute (facoltative)</p>
          <Spunte voci={PATOLOGIE} scelte={patologie} cambia={setPatologie} />
          <label>Esigenze particolari (sport, lavoro, turni…) <input name="esigenze" maxLength={300} /></label>
        </fieldset>
        <fieldset><legend>Pasti</legend>
          <Spunte voci={TIPI_PASTO} scelte={pasti} cambia={setPasti} />
          <div className="riga">
            <label>Giorni <input name="giorni" type="number" min={1} max={7} defaultValue={7} /></label>
            <label>Minuti per pasto <input name="minuti" type="number" inputMode="numeric" defaultValue={30} /></label>
            <label>Budget settimanale (€) <input name="budget" type="number" inputMode="numeric" /></label>
          </div>
          <label>Ingredienti disponibili (separati da virgola) <input name="ingredienti" /></label>
          <label>Quante volte a settimana, formato alimento:volte (es. pesce:3, legumi:4) <input name="frequenze" /></label>
        </fieldset>
        <button className="invio" disabled={caricamento || pasti.length === 0}>
          {caricamento ? "Preparo il piano…" : "Crea il piano"}
        </button>
      </form>

      {errore && <p className="avviso grave" role="alert">{errore}</p>}

      {esito && (
        <section>
          <div className="scheda">
            <b>Obiettivo: {esito.obiettivo.kcal} kcal al giorno</b> {esito.calorieAutomatiche ? "(calcolate)" : "(scelte da te)"}
            <div className="macro">Proteine {esito.obiettivo.proteineG} g · Carboidrati {esito.obiettivo.carboidratiG} g · Grassi {esito.obiettivo.grassiG} g</div>
          </div>
          {esito.avvisi.map((a, i) => <div key={i} className={`avviso ${a.gravita}`}>{a.testo}</div>)}
          <div className="schede">
            <button className={vista === "piano" ? "on" : ""} onClick={() => setVista("piano")}>Piano</button>
            <button className={vista === "spesa" ? "on" : ""} onClick={() => setVista("spesa")}>Lista della spesa</button>
          </div>

          {vista === "piano" && esito.piano.giorni.map((g, gi) => (
            <div className="scheda" key={gi}>
              <h3>{g.nome}</h3>
              {g.pasti.map((p, pi) => (
                <div className="pasto" key={pi}>
                  <b>{p.tipo}: {p.nome}</b>
                  <div className="macro">{p.kcal} kcal · P {p.proteine} · C {p.carboidrati} · G {p.grassi} · {p.minuti} min · {p.costoEuro} €</div>
                  <div>{p.ingredienti.map((x) => `${x.nome} ${x.grammi} g`).join(", ")}</div>
                  <small>{p.procedimento}</small>
                  <div><button type="button" className="sec pic" disabled={inSostituzione !== null} onClick={() => cambiaPasto(gi, pi)}>
                    {inSostituzione === `${gi}-${pi}` ? "Cerco…" : "Cambia pasto"}
                  </button></div>
                </div>
              ))}
            </div>
          ))}

          {vista === "spesa" && (
            <div className="scheda spesa">
              <ul>{esito.spesa.map((v) => (
                <li key={v.nome} className={presi.includes(v.nome) ? "fatto" : ""}>
                  <label className="spunta" style={{ border: 0, background: "none" }}>
                    <input type="checkbox" checked={presi.includes(v.nome)}
                      onChange={() => setPresi(presi.includes(v.nome) ? presi.filter((x) => x !== v.nome) : [...presi, v.nome])} />
                    {v.nome}: {v.grammi} g {v.giaDisponibile && <em>(già in casa)</em>}
                  </label>
                </li>
              ))}</ul>
              <div className="riga" style={{ marginTop: 10 }}>
                <button type="button" className="sec" onClick={copiaSpesa}>Copia</button>
                <button type="button" className="sec" onClick={() => window.print()}>Stampa</button>
              </div>
            </div>
          )}
          <p><i>{esito.nota}</i></p>
        </section>
      )}
    </main>
  );
}
