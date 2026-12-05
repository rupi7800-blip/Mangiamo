"use client";
import { useEffect, useRef } from "react";

export const SEZIONI = [
  { id: "alimentazione", nome: "Alimentazione" },
  { id: "pasti", nome: "Pasti" },
  { id: "prodotti", nome: "I tuoi prodotti" },
  { id: "archivio", nome: "Stagione e archivio alimenti" },
  { id: "profili", nome: "Profili e famiglia" },
  { id: "modelli", nome: "Modelli e consumi" },
  { id: "impostazioni", nome: "Impostazioni" },
] as const;
export type Sezione = (typeof SEZIONI)[number]["id"];
export const SEZIONE_INIZIALE: Sezione = "alimentazione";
export const èSezione = (x: unknown): x is Sezione => SEZIONI.some((s) => s.id === x);

/** Barra per scegliere la sezione. Frecce sinistra e destra spostano la scelta (come ogni barra di schede). */
export default function BarraSezioni({ attiva, scegli }: { attiva: Sezione; scegli: (s: Sezione) => void }) {
  const barra = useRef<HTMLDivElement>(null);
  // La scheda attiva resta visibile nella barra (su telefono la barra scorre).
  useEffect(() => { barra.current?.querySelector<HTMLElement>(`#sez-${attiva}`)?.scrollIntoView?.({ inline: "center", block: "nearest" }); }, [attiva]);
  function tasto(e: React.KeyboardEvent, i: number) {
    const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : e.key === "Home" ? -i : e.key === "End" ? SEZIONI.length - 1 - i : 0;
    if (!d) return;
    e.preventDefault();
    const n = SEZIONI[(i + d + SEZIONI.length) % SEZIONI.length];
    scegli(n.id);
    barra.current?.querySelector<HTMLButtonElement>(`#sez-${n.id}`)?.focus();
  }
  return (
    <nav className="barra-sezioni" aria-label="Sezioni">
      <div ref={barra} role="tablist" aria-label="Sezioni dell'app">
        {SEZIONI.map((s, i) => (
          <button key={s.id} id={`sez-${s.id}`} type="button" role="tab" aria-selected={attiva === s.id} aria-controls="pannello-sezione"
            tabIndex={attiva === s.id ? 0 : -1} className={attiva === s.id ? "on" : ""} onClick={() => scegli(s.id)} onKeyDown={(e) => tasto(e, i)}>{s.nome}</button>
        ))}
      </div>
    </nav>
  );
}
