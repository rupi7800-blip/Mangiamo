"use client";
import { useEffect, useRef } from "react";

export const SEZIONI = [
  { id: "alimentazione", nome: "Alimentazione" },
  { id: "pasti", nome: "Pasti" },
  { id: "prodotti", nome: "I tuoi prodotti" },
  { id: "archivio", nome: "Stagione e archivio alimenti" },
  { id: "profili", nome: "Profili e famiglia" },
  { id: "modelli", nome: "Modelli e consumi" },
] as const;
/** Disegni semplici (tratto sottile) per riconoscere le sezioni a colpo d'occhio. */
const ICONE: Record<string, string> = {
  alimentazione: "M12 21c-4 0-7-3-7-7 0-3 2-5 4-5 1.3 0 2 .6 3 .6s1.7-.6 3-.6c2 0 4 2 4 5 0 4-3 7-7 7zM12 8.5C12 6 13.5 4 16 3.5",
  pasti: "M7 3v7a2 2 0 0 0 2 2v9M11 3v7a2 2 0 0 1-2 2M5 3v7M17 21V3c-2 1-3.5 4-3.5 8 0 1.5 1.2 2.5 3.5 2.5",
  prodotti: "M3 6h18l-2 12H5L3 6zM8 6a4 4 0 0 1 8 0",
  archivio: "M12 3v18M12 8c0-3 2.5-5 6-5 0 3.5-2 6-6 6M12 14c0-2.5-2-4.5-5-4.5 0 3 1.8 5 5 5",
  profili: "M16 20v-1.5a3.5 3.5 0 0 0-3.5-3.5h-5A3.5 3.5 0 0 0 4 18.5V20M10 12a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM20 20v-1.5a3.5 3.5 0 0 0-2.5-3.3M15.5 5.2a3.5 3.5 0 0 1 0 6.6",
  modelli: "M4 7h10M18 7h2M4 17h2M10 17h10M14 4v6M6 14v6",
};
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
            tabIndex={attiva === s.id ? 0 : -1} className={attiva === s.id ? "on" : ""} onClick={() => scegli(s.id)} onKeyDown={(e) => tasto(e, i)}>
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d={ICONE[s.id]} /></svg><span>{s.nome}</span>
          </button>
        ))}
      </div>
    </nav>
  );
}
