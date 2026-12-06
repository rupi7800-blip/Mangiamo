"use client";

/** Tasto «Salva»: salva subito (il salvataggio automatico c'è già) e dice quando è stato fatto. */
export default function PulsanteSalva({ salva, stato }: { salva: () => void; stato: { tipo: "" | "lavoro" | "ok" | "errore"; testo: string } }) {
  return (
    <div className="riga salva" style={{ alignItems: "center", marginTop: 12 }}>
      <button type="button" className="invio" disabled={stato.tipo === "lavoro"} onClick={salva}>{stato.tipo === "lavoro" ? "Salvo…" : "Salva"}</button>
      {stato.testo && <span className={stato.tipo === "errore" ? "avviso grave" : "macro"} role={stato.tipo === "errore" ? "alert" : "status"}>{stato.testo}</span>}
    </div>
  );
}
