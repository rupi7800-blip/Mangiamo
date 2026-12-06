"use client";
import { useState } from "react";
import type { PianoEsempio } from "@/lib/piani-esempio";

/** Piani alimentari già posseduti, caricati dall'utente: l'IA li prende ad esempio. Si tolgono solo su richiesta, con conferma. */
export default function PianiEsempio({ piani, togli }: { piani: PianoEsempio[]; togli: (id: string) => void }) {
  const [conferma, setConferma] = useState<string | null>(null);
  if (!piani.length) return <p className="macro">Nessun piano caricato.</p>;
  return (
    <ul className="piani-esempio">
      {piani.map((p) => (
        <li key={p.id}>
          <div><b>{p.nome}</b><details><summary>Cosa ha letto l'IA{p.piatti?.length ? ` (${p.piatti.length} piatti)` : ""}</summary><p className="macro" style={{ whiteSpace: "pre-wrap" }}>{p.testo}</p>{p.piatti?.length ? <p className="macro"><b>Piatti riconosciuti:</b> {p.piatti.map((x) => `${x.pasto ? `${x.pasto}: ` : ""}${x.nome}`).join(" · ")}</p> : null}</details></div>
          {conferma === p.id
            ? <span><button type="button" className="sec pic" onClick={() => { togli(p.id); setConferma(null); }}>Sì, togli</button> <button type="button" className="sec pic" onClick={() => setConferma(null)}>Annulla</button></span>
            : <button type="button" className="sec pic" onClick={() => setConferma(p.id)}>Togli</button>}
        </li>
      ))}
    </ul>
  );
}
