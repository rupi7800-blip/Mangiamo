"use client";
import { useRef, useState } from "react";
import { ACCETTA, ErroreFile, NOMI_FORMATI, leggiFile } from "@/lib/lettura-file";
import type { RisultatoImportazione, TipoImportazione } from "@/lib/importa";
import type { Consumi } from "@/lib/modelli";

/**
 * Carica uno o più file (Excel, Word, testo, PDF, JSON, Markdown, PNG) e li fa leggere all'IA con la chiave dell'utente.
 * Il file non viene salvato: resta solo ciò che l'IA ne ricava e che l'utente può rivedere e togliere.
 */
export default function CaricaFile({ tipo, titolo, aiuto, intestazioni, haChiave, registra, ricevi }: {
  tipo: TipoImportazione; titolo: string; aiuto: string;
  intestazioni: () => Record<string, string>; haChiave: boolean; registra: (c?: Consumi) => void;
  /** Riceve ciò che l'IA ha letto da un file; restituisce un messaggio da mostrare (per esempio «Aggiunti 12 prodotti»). */
  ricevi: (nomeFile: string, r: RisultatoImportazione) => string;
}) {
  const campo = useRef<HTMLInputElement>(null);
  const [lavoro, setLavoro] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; testo: string }[]>([]);

  async function carica(files: FileList | null) {
    if (!files?.length || lavoro) return;
    if (!haChiave) { setMsg([{ ok: false, testo: "Inserisci prima la tua chiave IA, nella sezione «Modelli e consumi»." }]); return; }
    setLavoro(true); setMsg([]);
    const esiti: { ok: boolean; testo: string }[] = [];
    const tutti = Array.from(files);
    if (tutti.length > 5) esiti.push({ ok: false, testo: `Hai scelto ${tutti.length} file: ne leggo 5 alla volta. Gli altri ${tutti.length - 5} caricali dopo.` });
    for (const f of tutti.slice(0, 5)) {
      try {
        const c = await leggiFile(f);
        const corpo = "testo" in c ? { tipo, nome: c.nome, testo: c.testo } : { tipo, nome: c.nome, allegato: { mime: c.mime, base64: c.base64 } };
        const res = await fetch("/api/importa", { method: "POST", headers: intestazioni(), body: JSON.stringify(corpo) });
        const dati = await res.json().catch(() => ({}));
        if (!res.ok) { esiti.push({ ok: false, testo: `${c.nome}: ${dati.errore || "errore"}` }); continue; }
        registra(dati.consumi);
        esiti.push({ ok: true, testo: `${c.nome}: ${ricevi(c.nome, dati.risultato)}${"troncato" in c && c.troncato ? " Il file è molto lungo: ho letto solo l'inizio." : ""}` });
      } catch (e) {
        esiti.push({ ok: false, testo: `${f.name}: ${e instanceof ErroreFile ? e.message : "non sono riuscito a leggerlo."}` });
      }
    }
    setMsg(esiti); setLavoro(false);
    if (campo.current) campo.current.value = "";
  }

  return (
    <div className="scheda carica">
      <b>{titolo}</b>
      <p className="macro">{aiuto} Formati: {NOMI_FORMATI}. Massimo 4 MB a file. Il file viene letto dall'IA con la tua chiave e non viene salvato.</p>
      <input ref={campo} type="file" accept={ACCETTA} multiple hidden onChange={(e) => carica(e.target.files)} aria-label={titolo} />
      <div><button type="button" className="sec" disabled={lavoro} onClick={() => campo.current?.click()}>{lavoro ? "Leggo il file…" : "Scegli uno o più file"}</button></div>
      {msg.map((m, i) => <p key={i} className={m.ok ? "macro" : "avviso grave"} role={m.ok ? "status" : "alert"}>{m.testo}</p>)}
    </div>
  );
}
