"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { MIN_PASSPHRASE, cifraturaDisponibile } from "@/lib/cifratura";
import {
  ErroreBackup, apriFileBackup, chiaveDaFrase, creaFileBackup, intestazioneBackup, nomeFileBackup, nuovoSale, type ContenutoBackup,
} from "@/lib/backup";
import {
  cartellaSalvata, cartellaSupportata, leggiImpostazione, leggiUltimoBackup, permesso, richiediPermesso, scaricaFile, scegliCartella,
  scriviBackup, scriviImpostazione, type Destinazione,
} from "@/lib/cartella-backup";

const K_SALE = "mangiamo-backup-sale", K_AUTO = "mangiamo-backup-auto", K_ULTIMO = "mangiamo-backup-ultimo", K_IMPRONTA = "mangiamo-backup-impronta";
const lg = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const sc = (k: string, v: string | null) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch {} };
/** Impronta veloce (FNV-1a): serve solo a sapere se i dati sono cambiati dall'ultimo backup. */
function impronta(t: string): string { let h = 0x811c9dc5; for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(16) + ":" + t.length; }
const quando = (iso: string | null) => { if (!iso) return ""; const d = new Date(iso); return isNaN(+d) ? "" : d.toLocaleString("it-IT", { dateStyle: "short", timeStyle: "short" }); };

type Esito = { tipo: "ok" | "errore" | "info"; testo: string };
type Anteprima = { contenuto: ContenutoBackup; creato: string };

/**
 * Logica dei backup. Va usata in App (sempre montata), così il backup di fine sessione parte anche se la sezione non è aperta.
 * `leggi` restituisce i dati di adesso; `ripristina` li sostituisce con quelli di un backup.
 */
export function useBackup({ leggi, ripristina, condiviso }: { leggi: () => ContenutoBackup; ripristina: (c: ContenutoBackup) => Promise<void>; condiviso: boolean }) {
  const [pronto, setPronto] = useState(false);
  const [destinazione, setDestinazione] = useState<Destinazione | null>(null);
  const [accesso, setAccesso] = useState<PermissionState>("prompt");
  const [haFrase, setHaFrase] = useState(false);
  const [auto, setAutoStato] = useState(true);
  const [ultimo, setUltimo] = useState("");
  const [esito, setEsito] = useState<Esito | null>(null);
  const [lavoro, setLavoro] = useState(false);
  const [anteprima, setAnteprima] = useState<Anteprima | null>(null);
  const supporto = typeof window !== "undefined" && cartellaSupportata();
  const rif = useRef({ leggi, destinazione, auto, haFrase, lavoro: false });
  rif.current = { leggi, destinazione, auto, haFrase, lavoro };

  useEffect(() => {
    let vivo = true;
    (async () => {
      const [d, k] = await Promise.all([cartellaSalvata(), leggiImpostazione<CryptoKey>("chiave")]);
      if (!vivo) return;
      setDestinazione(d); setHaFrase(!!k && !!lg(K_SALE)); setAutoStato(lg(K_AUTO) !== "0"); setUltimo(lg(K_ULTIMO) ?? "");
      if (d) setAccesso(await permesso(d));
      setPronto(true);
    })();
    return () => { vivo = false; };
  }, []);

  /** Crea il file e lo mette nella cartella (o lo scarica). `automatico`: niente download e niente messaggi se non serve. */
  const faiBackup = useCallback(async (automatico: boolean): Promise<"ok" | "invariato" | "no"> => {
    const r = rif.current;
    if (r.lavoro && !automatico) return "no";
    const chiave = await leggiImpostazione<CryptoKey>("chiave"), sale = lg(K_SALE);
    if (!chiave || !sale) return "no";
    const contenuto = r.leggi();
    const firma = impronta(JSON.stringify(contenuto));
    if (automatico && firma === lg(K_IMPRONTA)) return "invariato";
    const testo = await creaFileBackup(contenuto, chiave, sale);
    const nome = nomeFileBackup();
    if (r.destinazione && (await permesso(r.destinazione)) === "granted") await scriviBackup(r.destinazione, nome, testo);
    else if (automatico) return "no";
    else scaricaFile(nome, testo);
    const adesso = new Date().toISOString();
    sc(K_IMPRONTA, firma); sc(K_ULTIMO, adesso); setUltimo(adesso);
    return "ok";
  }, []);

  // Fine sessione: quando la pagina passa in secondo piano o si chiude, copia nella cartella se ci sono modifiche.
  useEffect(() => {
    const finale = (e: Event) => {
      if (e.type === "visibilitychange" && document.visibilityState !== "hidden") return;
      const r = rif.current;
      if (!r.auto || !r.haFrase || !r.destinazione) return;
      void faiBackup(true).catch(() => sc("mangiamo-backup-fallito", "1"));
    };
    document.addEventListener("visibilitychange", finale);
    window.addEventListener("pagehide", finale);
    return () => { document.removeEventListener("visibilitychange", finale); window.removeEventListener("pagehide", finale); };
  }, [faiBackup]);

  async function impostaFrase(frase: string, ripeti: string) {
    if (!cifraturaDisponibile()) return setEsito({ tipo: "errore", testo: "Questo browser non permette di cifrare: il backup non si può fare in modo sicuro." });
    if (frase.length < MIN_PASSPHRASE) return setEsito({ tipo: "errore", testo: `La frase deve avere almeno ${MIN_PASSPHRASE} caratteri.` });
    if (frase !== ripeti) return setEsito({ tipo: "errore", testo: "Le due frasi non coincidono." });
    setLavoro(true);
    try {
      const sale = nuovoSale(), chiave = await chiaveDaFrase(frase, sale);
      if (!(await scriviImpostazione("chiave", chiave))) throw new Error("memoria");
      sc(K_SALE, sale); sc(K_IMPRONTA, null); setHaFrase(true);
      setEsito({ tipo: "ok", testo: "Frase impostata. Annotala in un posto sicuro: senza di lei i backup non si possono leggere." });
    } catch { setEsito({ tipo: "errore", testo: "Il browser non permette di conservare la chiave del backup." }); }
    finally { setLavoro(false); }
  }

  async function scegli() {
    const r = await scegliCartella();
    if (!r.ok) {
      const testi = {
        annullato: "Nessuna cartella scelta.",
        protetta: "Il browser non permette quella cartella: Documenti, Desktop e Download (e le cartelle di sistema) sono protette. Crea una cartella nuova, per esempio «Miei backup», dentro Documenti e sceglila.",
        bloccato: "Qui il browser non lascia scegliere una cartella (la pagina è dentro un riquadro). Apri l'app direttamente nella sua scheda, oppure usa il backup come file scaricato.",
        errore: "Non sono riuscito a usare quella cartella. Prova con una cartella nuova che hai creato tu, o usa il backup come file scaricato.",
      } as const;
      return setEsito({ tipo: r.motivo === "annullato" ? "info" : "errore", testo: testi[r.motivo] });
    }
    const d = r.destinazione;
    setDestinazione(d); setAccesso("granted");
    setEsito({ tipo: "ok", testo: `Cartella pronta: «Mangiamo-backup» dentro «${d.scelta}».` });
  }
  async function riattiva() {
    if (!destinazione) return;
    const ok = await richiediPermesso(destinazione);
    setAccesso(ok ? "granted" : "denied");
    if (ok) { sc("mangiamo-backup-fallito", null); await manuale(); }
    else setEsito({ tipo: "errore", testo: "Accesso alla cartella non concesso." });
  }
  async function manuale() {
    setLavoro(true); setEsito(null);
    try {
      if (destinazione && accesso !== "granted" && !(await richiediPermesso(destinazione))) throw new Error("accesso");
      if (destinazione) setAccesso("granted");
      const r = await faiBackup(false);
      setEsito(r === "ok"
        ? { tipo: "ok", testo: destinazione ? `Backup salvato nella cartella «Mangiamo-backup» (dentro «${destinazione.scelta}»).` : "Backup scaricato: lo trovi nei Download del dispositivo." }
        : { tipo: "errore", testo: "Prima imposta la frase del backup." });
    } catch { setEsito({ tipo: "errore", testo: "Non sono riuscito a salvare il backup nella cartella. Controlla l'accesso o scegline un'altra." }); }
    finally { setLavoro(false); }
  }
  function cambiaAuto(v: boolean) { setAutoStato(v); sc(K_AUTO, v ? "1" : "0"); }

  /** Apre un backup (da file o dalla cartella) e mostra cosa contiene, senza ancora sostituire niente. */
  async function apri(testo: string, frase: string) {
    setEsito(null); setAnteprima(null); setLavoro(true);
    try {
      const f = intestazioneBackup(testo);
      const chiave = await leggiImpostazione<CryptoKey>("chiave");
      const mia = chiave && lg(K_SALE) === f.sale && !frase.trim();
      if (!mia && !frase.trim()) throw new ErroreBackup("Scrivi la frase con cui hai fatto il backup.");
      setAnteprima(await apriFileBackup(testo, mia ? chiave! : frase));
    } catch (e) { setEsito({ tipo: "errore", testo: e instanceof ErroreBackup ? e.message : "Non riesco a leggere il file." }); }
    finally { setLavoro(false); }
  }
  async function daFile(file: File, frase: string) {
    if (file.size > 25_000_000) return setEsito({ tipo: "errore", testo: "Il file è troppo grande per essere un backup di Mangiamo." });
    await apri(await file.text(), frase);
  }
  async function daCartella(frase: string) {
    if (!destinazione) return;
    try {
      if (accesso !== "granted" && !(await richiediPermesso(destinazione))) return setEsito({ tipo: "errore", testo: "Accesso alla cartella non concesso." });
      setAccesso("granted");
      const u = await leggiUltimoBackup(destinazione);
      if (!u) return setEsito({ tipo: "info", testo: "Nella cartella non c'è ancora nessun backup." });
      await apri(u.testo, frase);
    } catch { setEsito({ tipo: "errore", testo: "Non riesco a leggere la cartella." }); }
  }
  async function conferma() {
    if (!anteprima) return;
    setLavoro(true);
    try {
      // Prima una copia dei dati attuali (se il backup è pronto), così nulla va perso per sbaglio.
      if (rif.current.haFrase) { try { await faiBackup(false); } catch {} }
      await ripristina(anteprima.contenuto);
      setEsito({ tipo: "ok", testo: `Dati ripristinati dal backup del ${quando(anteprima.creato)}.` }); setAnteprima(null);
    } catch { setEsito({ tipo: "errore", testo: "Il ripristino non è riuscito: i dati attuali non sono stati toccati." }); }
    finally { setLavoro(false); }
  }

  const fallitoAutomatico = pronto && !!destinazione && auto && accesso !== "granted";
  return { pronto, supporto, destinazione, accesso, haFrase, auto, ultimo, esito, lavoro, anteprima, condiviso, fallitoAutomatico,
    impostaFrase, scegli, riattiva, manuale, cambiaAuto, daFile, daCartella, conferma, annulla: () => setAnteprima(null) };
}

/** Pannello nelle impostazioni: cartella, frase, backup manuale e automatico, ripristino. */
export default function PannelloBackup({ b }: { b: ReturnType<typeof useBackup> }) {
  const [frase, setFrase] = useState(""), [ripeti, setRipeti] = useState(""), [fraseRip, setFraseRip] = useState("");
  const [cambia, setCambia] = useState(false);
  return (
    <fieldset id="backup"><legend>Backup dei dati</legend>
      <p className="macro">Copia di sicurezza di tutte le persone, i piani, i profili, i prodotti e le scelte, nello stesso formato con cui l&apos;app li conserva: se l&apos;app si rovina o viene cancellata, li ricarichi da qui. Il file è <b>cifrato</b> con una tua frase (contiene dati di salute) e <b>non contiene la chiave IA</b>.</p>

      {(!b.haFrase || cambia) ? (
        <form onSubmit={(e) => { e.preventDefault(); void b.impostaFrase(frase, ripeti).then(() => { setFrase(""); setRipeti(""); setCambia(false); }); }}>
          <label>Frase del backup (almeno {MIN_PASSPHRASE} caratteri)
            <input type="password" autoComplete="new-password" value={frase} onChange={(e) => setFrase(e.target.value)} /></label>
          <label>Ripeti la frase
            <input type="password" autoComplete="new-password" value={ripeti} onChange={(e) => setRipeti(e.target.value)} /></label>
          <p className="macro"><b>Annotala in un posto sicuro.</b> Non viene salvata da nessuna parte e non si può recuperare: serve per ricaricare i dati, soprattutto se l&apos;app viene cancellata.{b.haFrase && " Cambiandola, i backup già fatti si aprono ancora con la frase vecchia."}</p>
          <div className="riga"><button className="sec" disabled={b.lavoro || !frase}>Imposta la frase</button>{cambia && <button type="button" className="sec pic" onClick={() => setCambia(false)}>Annulla</button>}</div>
        </form>
      ) : (
        <>
          <p className="macro" role="status">Frase del backup impostata. <button type="button" className="sec pic" onClick={() => setCambia(true)}>Cambia frase</button></p>

          <h4 style={{ margin: "12px 0 4px" }}>Cartella di destinazione</h4>
          {!b.supporto ? (
            <p className="avviso info">Questo browser non può scrivere in una cartella scelta da te: il backup si scarica come file nei Download. Per la cartella e il backup automatico usa Chrome o Edge (computer e Android).</p>
          ) : b.destinazione ? (
            <p className="macro">Cartella: <b>Mangiamo-backup</b>, dentro «{b.destinazione.scelta}». <button type="button" className="sec pic" onClick={() => void b.scegli()}>Scegli un&apos;altra cartella</button></p>
          ) : (
            <div><p className="macro">Non hai ancora scelto dove salvare. L&apos;app creerà la cartella «Mangiamo-backup» dentro quella che indichi.</p>
              <button type="button" className="sec" onClick={() => void b.scegli()}>Scegli la cartella</button></div>
          )}

          <div className="riga" style={{ marginTop: 8 }}>
            <button type="button" className="sec" disabled={b.lavoro} onClick={() => void b.manuale()}>Fai il backup adesso</button>
          </div>
          {b.supporto && b.destinazione && (
            <label className="spunta"><input type="checkbox" checked={b.auto} onChange={(e) => b.cambiaAuto(e.target.checked)} />Backup automatico alla fine di ogni sessione (quando chiudi l&apos;app o la lasci in secondo piano)</label>
          )}
          {b.fallitoAutomatico && (
            <div className="avviso attenzione" role="alert">Il browser ha tolto l&apos;accesso alla cartella: senza non posso fare il backup automatico.{" "}
              <button type="button" className="sec pic" onClick={() => void b.riattiva()}>Riattiva l&apos;accesso</button></div>
          )}
          <p className="macro">{b.ultimo ? `Ultimo backup: ${quando(b.ultimo)}.` : "Nessun backup ancora fatto da questo dispositivo."} Conservo le ultime 10 copie nella cartella.</p>
        </>
      )}

      <h4 style={{ margin: "14px 0 4px" }}>Ripristina da un backup</h4>
      {b.condiviso ? (
        <p className="macro">I dati sono condivisi online con la famiglia: il ripristino da qui è disattivato per non modificare i dati degli altri.</p>
      ) : (
        <>
          <label>Frase del backup (lascia vuoto se è un backup fatto da questo dispositivo)
            <input type="password" autoComplete="off" value={fraseRip} onChange={(e) => setFraseRip(e.target.value)} /></label>
          <div className="riga">
            <label className="sec" style={{ cursor: "pointer", display: "inline-block" }}>Scegli un file di backup…
              <input type="file" accept=".json,application/json" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void b.daFile(f, fraseRip); }} /></label>
            {b.supporto && b.destinazione && <button type="button" className="sec" disabled={b.lavoro} onClick={() => void b.daCartella(fraseRip)}>Usa l&apos;ultimo della cartella</button>}
          </div>
          {b.anteprima && (
            <div className="scheda" role="alert">
              <div>Backup del <b>{quando(b.anteprima.creato)}</b>: {b.anteprima.contenuto.famiglia.membri.length} {b.anteprima.contenuto.famiglia.membri.length === 1 ? "persona" : "persone"} ({b.anteprima.contenuto.famiglia.membri.map((m) => m.nome).join(", ")}).</div>
              <div className="macro">Sostituirà tutti i dati attuali di questo dispositivo{b.haFrase ? "; prima ne faccio una copia" : ""}.</div>
              <div className="riga"><button type="button" className="sec" disabled={b.lavoro} onClick={() => void b.conferma()}>Sostituisci i dati</button><button type="button" className="sec pic" onClick={b.annulla}>Annulla</button></div>
            </div>
          )}
        </>
      )}
      {b.esito && <p className={`avviso ${b.esito.tipo === "errore" ? "attenzione" : "info"}`} role={b.esito.tipo === "errore" ? "alert" : "status"}>{b.esito.testo}</p>}
    </fieldset>
  );
}
