"use client";
import { useState } from "react";
import { ALIMENTAZIONI, ATTIVITA, OBIETTIVI, PATOLOGIE, TIPI_PASTO } from "@/lib/schema";

const lista = (s: string) => s.split(",").map((x) => x.trim()).filter(Boolean);

export default function Pagina() {
  const [patologie, setPatologie] = useState<string[]>([]);
  const [pasti, setPasti] = useState<string[]>(["colazione", "pranzo", "cena"]);
  const [caricamento, setCaricamento] = useState(false);
  const [esito, setEsito] = useState<any>(null);
  const [errore, setErrore] = useState("");

  const alterna = (v: string[], set: (x: string[]) => void, x: string) =>
    set(v.includes(x) ? v.filter((y) => y !== x) : [...v, x]);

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
    setCaricamento(true); setErrore(""); setEsito(null);
    const res = await fetch("/api/piano", { method: "POST", body: JSON.stringify(corpo) });
    const dati = await res.json();
    setCaricamento(false);
    res.ok ? setEsito(dati) : setErrore(dati.errore || "Errore");
  }

  const Sel = ({ nome, opzioni }: { nome: string; opzioni: readonly string[] }) => (
    <select name={nome}>{opzioni.map((o) => <option key={o}>{o}</option>)}</select>
  );

  return (
    <main>
      <h1>Mangiamo</h1>
      <p>Piano alimentare personalizzato, generato dall'intelligenza artificiale e controllato dal sistema.</p>
      <form onSubmit={invia}>
        <fieldset><legend>Profilo</legend>
          <div className="riga">
            <label>Sesso <Sel nome="sesso" opzioni={["uomo", "donna"]} /></label>
            <label>Età <input name="eta" type="number" required defaultValue={40} /></label>
            <label>Peso (kg) <input name="peso" type="number" step="0.1" required defaultValue={75} /></label>
            <label>Altezza (cm) <input name="altezza" type="number" required defaultValue={175} /></label>
          </div>
          <label>Attività <Sel nome="attivita" opzioni={ATTIVITA} /></label>
          <label>Obiettivo <Sel nome="obiettivo" opzioni={OBIETTIVI} /></label>
          <label>Calorie decise da te (vuoto = calcolo automatico) <input name="kcal" type="number" /></label>
        </fieldset>
        <fieldset><legend>Alimentazione</legend>
          <label>Tipo <Sel nome="alimentazione" opzioni={ALIMENTAZIONI} /></label>
          <div className="riga">{PATOLOGIE.map((p) => (
            <label key={p}><input type="checkbox" checked={patologie.includes(p)} onChange={() => alterna(patologie, setPatologie, p)} />{p}</label>
          ))}</div>
          <label>Esigenze particolari (sport, lavoro, turni…) <input name="esigenze" maxLength={300} /></label>
        </fieldset>
        <fieldset><legend>Pasti</legend>
          <div className="riga">{TIPI_PASTO.map((t) => (
            <label key={t}><input type="checkbox" checked={pasti.includes(t)} onChange={() => alterna(pasti, setPasti, t)} />{t}</label>
          ))}</div>
          <div className="riga">
            <label>Giorni <input name="giorni" type="number" min={1} max={7} defaultValue={7} /></label>
            <label>Minuti per pasto <input name="minuti" type="number" defaultValue={30} /></label>
            <label>Budget settimanale (€) <input name="budget" type="number" /></label>
          </div>
          <label>Ingredienti disponibili (separati da virgola) <input name="ingredienti" size={50} /></label>
          <label>Frequenze, formato alimento:volte (es. pesce:3, legumi:4) <input name="frequenze" size={50} /></label>
        </fieldset>
        <button disabled={caricamento || pasti.length === 0}>{caricamento ? "Preparo il piano…" : "Crea il piano"}</button>
      </form>

      {errore && <p className="avviso grave">{errore}</p>}
      {esito && (
        <section>
          <h2>Obiettivo: {esito.obiettivo.kcal} kcal {esito.calorieAutomatiche ? "(calcolate)" : "(scelte da te)"}</h2>
          <p>Proteine {esito.obiettivo.proteineG} g · Carboidrati {esito.obiettivo.carboidratiG} g · Grassi {esito.obiettivo.grassiG} g</p>
          {esito.avvisi.map((a: any, i: number) => <div key={i} className={`avviso ${a.gravita}`}>{a.testo}</div>)}
          {esito.piano.giorni.map((g: any) => (
            <div key={g.nome}><h3>{g.nome}</h3>
              {g.pasti.map((p: any, i: number) => (
                <div className="pasto" key={i}>
                  <b>{p.tipo}: {p.nome}</b> — {p.kcal} kcal · P {p.proteine} · C {p.carboidrati} · G {p.grassi} · {p.minuti} min · {p.costoEuro} €
                  <div>{p.ingredienti.map((x: any) => `${x.nome} ${x.grammi} g`).join(", ")}</div>
                  <small>{p.procedimento}</small>
                </div>
              ))}
            </div>
          ))}
          <p><i>{esito.nota}</i></p>
        </section>
      )}
    </main>
  );
}
