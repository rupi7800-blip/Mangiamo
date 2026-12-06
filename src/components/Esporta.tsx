"use client";
import { useState } from "react";
import { AMBITI, ETICHETTA_FORMATO, FORMATI, type Ambito, type Formato, type ListaEsportata, type PersonaEsportata } from "@/lib/esporta/index";

/** Salva il piano e/o la lista della spesa in PDF, Excel, Word o testo. Tutto avviene sul dispositivo. */
type Contenuto = { persone: PersonaEsportata[]; lista?: ListaEsportata };
export default function Esporta({ nomeApp, nomeAttivo, singolo, famiglia: fam, preferisciFamiglia }: {
  nomeApp: string; nomeAttivo: string; singolo: Contenuto; famiglia: Contenuto | null; preferisciFamiglia: boolean;
}) {
  // «Per chi»: tutta la famiglia oppure solo la persona aperta. I file piano e lista della spesa seguono questa scelta, non la scheda aperta.
  const [per, setPer] = useState<"famiglia" | "singolo">(preferisciFamiglia ? "famiglia" : "singolo");
  const sceltaPer = fam && preferisciFamiglia ? per : "singolo";
  const { persone, lista } = sceltaPer === "famiglia" && fam ? fam : singolo;
  const famiglia = sceltaPer === "famiglia";
  const [ambito, setAmbito] = useState<Ambito>("tutto");
  const [ridotto, setRidotto] = useState(false);
  const [lavoro, setLavoro] = useState<Formato | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; testo: string } | null>(null);

  const serveIlPiano = ambito !== "spesa", serveLaLista = ambito !== "piano";
  const manca = (serveIlPiano && persone.length === 0) ? "Crea prima un piano per esportarlo."
    : (ambito === "spesa" && !lista) ? "La lista della spesa è vuota."
    : null;

  async function esporta(formato: Formato) {
    if (manca || lavoro) return;
    setLavoro(formato); setMsg(null);
    try {
      const E = await import("@/lib/esporta/index"); // si carica solo quando serve
      const data = new Date();
      const doc = E.costruisciDocumento({ nomeApp, data, ambito, persone, lista: serveLaLista ? lista : undefined, famiglia, ridotto: ridotto && famiglia });
      const nome = E.nomeFile({ nomeApp, ambito, persone: persone.map((p) => p.nome), data, formato });
      E.scarica(nome, formato, E.genera(doc, formato));
      setMsg({ ok: true, testo: `Creato ${nome}` });
    } catch {
      setMsg({ ok: false, testo: "Non sono riuscito a creare il file. Riprova." });
    }
    setLavoro(null);
  }

  return (
    <div className="scheda">
      <b>Esporta</b>
      {fam && preferisciFamiglia && (
        <label>Per chi
          <select value={per} onChange={(e) => { setPer(e.target.value as "famiglia" | "singolo"); setMsg(null); }}>
            <option value="famiglia">Tutta la famiglia ({fam.persone.map((p) => p.nome).join(", ") || "nessun piano"})</option>
            <option value="singolo">Solo {nomeAttivo}</option>
          </select>
        </label>
      )}
      <label>Cosa vuoi esportare{famiglia && persone.length > 1 ? " (piani di tutta la famiglia)" : ""}
        <select value={ambito} onChange={(e) => { setAmbito(e.target.value as Ambito); setMsg(null); }}>
          {AMBITI.map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}
        </select>
      </label>
      {famiglia && persone.length > 1 && serveIlPiano && (
        <label className="spunta">
          <input type="checkbox" checked={ridotto} onChange={(e) => { setRidotto(e.target.checked); setMsg(null); }} />
          Un unico foglio ridotto per il piano della famiglia (nome, giorno, pasto, piatto, ingredienti e quantità)
        </label>
      )}
      <div className="riga">
        {FORMATI.map((f) => (
          <button key={f} type="button" className="sec" disabled={!!manca || lavoro !== null} onClick={() => esporta(f)}>
            {lavoro === f ? "Creo…" : ETICHETTA_FORMATO[f]}
          </button>
        ))}
      </div>
      {manca && <p className="macro">{manca}</p>}
      {msg && <p className={msg.ok ? "macro" : "avviso grave"} role={msg.ok ? "status" : "alert"}>{msg.testo}</p>}
    </div>
  );
}
