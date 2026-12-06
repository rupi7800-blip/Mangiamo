"use client";
import { CHIAVE_IA, NOME_APP } from "@/lib/config";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ALIMENTAZIONI, ATTIVITA, OBIETTIVI, PATOLOGIE, TIPI_PASTO } from "@/lib/schema";
import type { Archivio } from "@/lib/archivio";
import { sommaConsumo, type Consumi, type Scelte } from "@/lib/modelli";
import { riepilogoFabbisogno } from "@/lib/fabbisogno";
import { creaPianoInterno, cambiaPastoInterno } from "@/lib/motore/piano-interno";
import PannelloIA, { type Registro } from "./PannelloIA";
import { leggiProtetto, scriviProtetto } from "@/lib/memoria";
import ListaSpesa from "./ListaSpesa";
import ScegliPersone from "./ScegliPersone";
import ArchivioAlimenti from "./ArchivioAlimenti";
import BarraSezioni, { SEZIONE_INIZIALE, èSezione, type Sezione } from "./BarraSezioni";
import CaricaFile from "./CaricaFile";
import PianiEsempio from "./PianiEsempio";
import { aggiungiAlimento, preparaAlimento } from "@/lib/alimenti";
import { aggiungiPianoEsempio, togliPianoEsempio } from "@/lib/piani-esempio";
import { MAX_PRODOTTI, aggiungiProdotto, preparaProdotto } from "@/lib/prodotti";
import type { RisultatoImportazione } from "@/lib/importa";
import RipartoPasti from "./RipartoPasti";
import Esporta from "./Esporta";
import ScegliPasti from "./ScegliPasti";
import PulsanteSalva from "./PulsanteSalva";
import { derivaEsito, modoPasti, type ModoPasti } from "@/lib/pasti-famiglia";
import { aggiungiDaEvitare } from "@/lib/da-evitare";
import DaEvitare from "./DaEvitare";
import RicercaWeb from "./RicercaWeb";
import PastiFissi from "./PastiFissi";
import PrioritaFonti from "./PrioritaFonti";
import PiattiMiei from "./PiattiMiei";
import RiepilogoListe from "./RiepilogoListe";
import { tuttiIPiatti } from "@/lib/piani-esempio";
import PannelloBackup, { useBackup } from "./Backup";
import { ricordaPiano } from "@/lib/varieta";
import { applicaPastiFissi } from "@/lib/pasti-fissi";
import EditorPasto from "./EditorPasto";
import { aggiungiPasto, daPasto, pastoVuoto, tipoProposto, togliPastoDelUtente, type Pasto } from "@/lib/pasto-utente";
import { ricalcolaEsito } from "@/lib/ricalcolo";
import { sostituisciPastoNelPiano } from "@/lib/spesa";
import type { ListaEsportata, PersonaEsportata } from "@/lib/esporta/index";
import { CostoFamiglia, CostoRealeRiga, CostoSpesa } from "./CostoSpesa";
import SpeseReali from "./SpeseReali";
import { aggiungiPrezzi, costoReale, prezzoDaRiga, sommaCostiReali, unisciPrezzi } from "@/lib/spese-reali";
import { descriviCosto, formattaEuro, riepilogoCosto, sommaCosti } from "@/lib/spesa";
import { inTesto, ripartoPredefinito } from "@/lib/riparto";
import { descriviProdotto, type ProdottoSpesa } from "@/lib/prodotti";
import { NOME_ZONA, STAGIONI, ZONE, prodottiDiStagione, stagioneCorrente, type Stagione, type Zona } from "@/lib/stagione";
import {
  DATI_INIZIALI, budgetDi, costruisciCorpo, giorniValidi, membriDelNucleo, nuovoMembro, unisciSpesa, type Dati, type Esito, type Membro,
} from "@/lib/famiglia";

const CHIAVE = CHIAVE_IA;
const SEZIONE = "mangiamo-sezione";
const MODELLI = "mangiamo-modelli";
const CONSUMI = "mangiamo-consumi";
const leggiJson = <T,>(k: string, vuoto: T): T => { try { return JSON.parse(localStorage.getItem(k) ?? "") as T; } catch { return vuoto; } };
/** Il browser può rifiutare la memoria (navigazione privata, dati bloccati). */
const memoriaDisponibile = () => { try { localStorage.setItem("mangiamo-prova", "1"); localStorage.removeItem("mangiamo-prova"); return true; } catch { return false; } };
const ATTIVO = "mangiamo-attivo";
const leggi = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const scrivi = (k: string, v: string | null) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch {} };

function Scelta({ valore, opzioni, cambia, id }: { valore: string; opzioni: readonly string[]; cambia: (v: string) => void; id: string }) {
  return <select id={id} value={valore} onChange={(e) => cambia(e.target.value)}>{opzioni.map((o) => <option key={o}>{o}</option>)}</select>;
}

function Spunte({ voci, scelte, cambia }: { voci: readonly string[]; scelte: string[]; cambia: (v: string[]) => void }) {
  return <div className="riga">{voci.map((v) => (
    <label className="spunta" key={v}>
      <input type="checkbox" checked={scelte.includes(v)}
        onChange={() => cambia(scelte.includes(v) ? scelte.filter((x) => x !== v) : [...scelte, v])} />{v}
    </label>
  ))}</div>;
}

export default function App({ archivio, testa, nomeIniziale }: { archivio: Archivio; testa?: ReactNode; nomeIniziale?: string }) {
  const [chiave, setChiave] = useState("");
  const [salvata, setSalvata] = useState(""); // chiave già memorizzata su questo dispositivo
  const [esitoChiave, setEsitoChiave] = useState("");
  const [scelte, setScelte] = useState<Scelte>({});
  const [registro, setRegistro] = useState<Registro>({});
  const [memoriaOk, setMemoriaOk] = useState(true);
  const [membri, setMembri] = useState<Membro[]>(() => [nuovoMembro("Io")]);
  const [attivoId, setAttivoId] = useState("");
  const [pronto, setPronto] = useState(false);
  const [erroreArchivio, setErroreArchivio] = useState("");
  const [avvisoArchivio, setAvvisoArchivio] = useState(""); // righe della famiglia non valide o illeggibili (non mostrate)
  const [inChiaro, setInChiaro] = useState(false); // il browser non permette di cifrare i dati salvati sul dispositivo
  const [primoAvvio, setPrimoAvvio] = useState(false);
  const [primoNome, setPrimoNome] = useState(nomeIniziale ?? "");
  const [nuovoNome, setNuovoNome] = useState("");
  const [conferma, setConferma] = useState(false);
  const [lavoro, setLavoro] = useState<string | null>(null); // id della persona in corso, o "pasto"
  const [errore, setErrore] = useState("");
  const [vista, setVista] = useState<"piano" | "spesa" | "famiglia">("piano");
  const [presi, setPresi] = useState<string[]>([]);
  const [sceltaPersone, setSceltaPersone] = useState(false); // «Scelgo le persone» (la scelta vera sta nel campo incluso di ogni persona)
  const [editor, setEditor] = useState<{ giorno: number; indice: number | null } | null>(null); // pasto in modifica (indice null = nuovo)
  const inCorso = useRef(false);
  const [sezione, setSezioneStato] = useState<Sezione>(SEZIONE_INIZIALE); // Alimentazione è la schermata di partenza

  // Carica la chiave IA (solo su questo dispositivo) e le persone dall'archivio.
  const daSalvare = useRef(false);
  const ultimoSalvato = useRef("");
  useEffect(() => {
    setMemoriaOk(memoriaDisponibile());
    // La chiave IA sta nel browser solo cifrata. Una chiave salvata in chiaro da una versione precedente si legge e si rimette subito cifrata.
    leggiProtetto(CHIAVE).then((k) => {
      if (!k) return;
      setChiave((cur) => cur || k); setSalvata(k);
      if (!(leggi(CHIAVE) ?? "").startsWith("enc1:")) scriviProtetto(CHIAVE, k, { soloCifrato: true });
    });
    setScelte(leggiJson<Scelte>(MODELLI, {})); setRegistro(leggiJson<Registro>(CONSUMI, {}));
    let vivo = true;
    const carica = async () => {
      if (daSalvare.current) return; // non sovrascrivere modifiche non ancora salvate
      try {
        const m = await archivio.carica();
        if (!vivo) return;
        const lista = m.length ? m : [nuovoMembro(nomeIniziale || "Persona")];
        ultimoSalvato.current = JSON.stringify(m);
        setAvvisoArchivio((archivio.problemi?.() ?? []).join(" "));
        setPrimoAvvio(m.length === 0); // nessuna persona: chiedo il nome invece di inventarlo
        setMembri(lista);
        setAttivoId((cur) => (lista.some((x) => x.id === cur) ? cur : lista.some((x) => x.id === leggi(ATTIVO)) ? leggi(ATTIVO)! : lista[0].id));
        setPronto(true); setErroreArchivio("");
      } catch { if (vivo) setErroreArchivio("Non riesco a leggere i dati della famiglia. Controlla la connessione."); }
    };
    carica();
    const alRitorno = () => { if (document.visibilityState === "visible" && archivio.condiviso) carica(); };
    document.addEventListener("visibilitychange", alRitorno);
    return () => { vivo = false; document.removeEventListener("visibilitychange", alRitorno); };
  }, [archivio]);

  // Salva (con una breve attesa) ogni volta che le persone cambiano.
  useEffect(() => {
    if (!pronto || primoAvvio) return;
    const istantanea = JSON.stringify(membri);
    if (istantanea === ultimoSalvato.current) return;
    daSalvare.current = true;
    const t = setTimeout(async () => {
      try { await archivio.salva(membri); ultimoSalvato.current = istantanea; setErroreArchivio(""); setInChiaro(archivio.cifratura?.() === "chiaro"); }
      catch { setErroreArchivio("Salvataggio non riuscito: le modifiche restano qui e riprovo alla prossima modifica."); }
      finally { daSalvare.current = false; }
    }, 150); // breve: chi chiude l'app subito dopo aver creato il piano non deve perderlo
    return () => clearTimeout(t);
  }, [membri, pronto, primoAvvio, archivio]);
  // Chiede al browser di non cancellare i dati dell'app quando manca spazio (il piano deve restare finché non ne crei un altro).
  useEffect(() => { try { void navigator.storage?.persist?.(); } catch {} }, []);
  // Se la pagina viene chiusa o nascosta con modifiche in attesa, salva subito.
  const membriRef = useRef(membri);
  membriRef.current = membri;
  useEffect(() => {
    const subito = (e: Event) => {
      if (daSalvare.current && (e.type === "pagehide" || document.visibilityState === "hidden")) {
        const istantanea = JSON.stringify(membriRef.current);
        archivio.salva(membriRef.current).then(() => { ultimoSalvato.current = istantanea; }).catch(() => {});
      }
    };
    document.addEventListener("visibilitychange", subito);
    window.addEventListener("pagehide", subito);
    return () => { document.removeEventListener("visibilitychange", subito); window.removeEventListener("pagehide", subito); };
  }, [archivio]);
  useEffect(() => { if (attivoId) scrivi(ATTIVO, attivoId); }, [attivoId]);
  // Tasto «Salva»: salva subito, senza aspettare il salvataggio automatico.
  const [statoSalva, setStatoSalva] = useState<{ tipo: "" | "lavoro" | "ok" | "errore"; testo: string }>({ tipo: "", testo: "" });
  const salvaOra = async () => {
    setStatoSalva({ tipo: "lavoro", testo: "" });
    const attuali = membriRef.current, istantanea = JSON.stringify(attuali);
    try {
      await archivio.salva(attuali); ultimoSalvato.current = istantanea; setErroreArchivio(""); setInChiaro(archivio.cifratura?.() === "chiaro");
      setStatoSalva({ tipo: "ok", testo: `Salvato alle ${new Date().toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" })}.` });
    } catch { setStatoSalva({ tipo: "errore", testo: "Salvataggio non riuscito: le modifiche restano qui, riprova." }); }
  };
  const tastoSalva = <PulsanteSalva salva={salvaOra} stato={statoSalva} />;
  // Ricorda l'ultima sezione aperta.
  useEffect(() => { const x = leggi(SEZIONE); if (èSezione(x)) setSezioneStato(x); }, []);
  const vaiA = (x: Sezione) => { setSezioneStato(x); scrivi(SEZIONE, x); if (typeof window !== "undefined") window.scrollTo({ top: 0 }); };

  const attivo = membri.find((m) => m.id === attivoId) ?? membri[0];
  const d = attivo.dati;
  const stagioneOra = prodottiDiStagione(
    (STAGIONI as readonly string[]).includes(d.stagione) ? (d.stagione as Stagione) : stagioneCorrente(),
    (ZONE as readonly string[]).includes(d.zona) ? (d.zona as Zona) : undefined);
  const esito = attivo.esito;
  const riep = riepilogoFabbisogno(d);
  const salvaChiave = () => {
    const v = chiave.trim(); if (!v) return;
    scriviProtetto(CHIAVE, v, { soloCifrato: true }).then((r) => {
      if (r === "cifrato") { setSalvata(v); setEsitoChiave("Chiave salvata, cifrata, su questo dispositivo."); }
      else setEsitoChiave("Il browser non permette di salvarla in modo sicuro: dovrai riscriverla ogni volta.");
    });
  };
  const rimuoviChiave = () => { scriviProtetto(CHIAVE, null); setChiave(""); setSalvata(""); setEsitoChiave("Chiave rimossa da questo dispositivo."); };
  async function interpretaIngredienti() {
    if (!d.ingredienti.trim() || inCorso.current) return;
    if (!chiave.trim()) { setErrore("Inserisci prima la tua chiave IA."); return; }
    inCorso.current = true; setLavoro("estrai"); setErrore("");
    try {
      const res = await fetch("/api/estrai", { method: "POST", headers: intestazioni(), body: JSON.stringify({ testo: d.ingredienti }) });
      const dati = await res.json();
      if (res.ok) registra(dati.consumi);
      if (res.ok && dati.ingredienti?.length) agg("ingredienti", dati.ingredienti.join(", "));
      else setErrore(dati.errore || "Non ho trovato alimenti nel testo.");
    } catch { setErrore("Connessione non riuscita."); }
    finally { setLavoro(null); inCorso.current = false; }
  }
  const cambiaScelte = (x: Scelte) => { setScelte(x); scrivi(MODELLI, JSON.stringify(x)); };
  /** Somma i consumi di una risposta al registro del dispositivo (per compito e modello). */
  const registra = (c?: Consumi) => {
    if (!c) return;
    setRegistro((prec) => {
      const nuovo = { ...prec };
      for (const [compito, u] of Object.entries(c)) if (u) { const k = `${compito}|${u.modello}`; nuovo[k] = sommaConsumo(nuovo[k], u); }
      scrivi(CONSUMI, JSON.stringify(nuovo));
      return nuovo;
    });
  };
  const azzeraConsumi = () => { setRegistro({}); scrivi(CONSUMI, null); };

  // Backup: i dati di adesso (stesso formato di quelli salvati sul dispositivo) e il ripristino da un backup.
  const attivoRef = useRef(attivoId); attivoRef.current = attivoId;
  const scelteRef = useRef(scelte); scelteRef.current = scelte;
  const registroRef = useRef(registro); registroRef.current = registro;
  const backup = useBackup({
    condiviso: !!archivio.condiviso,
    leggi: () => ({ famiglia: { membri: membriRef.current, attivo: attivoRef.current }, modelli: scelteRef.current as Record<string, unknown>, consumi: registroRef.current as Record<string, unknown> }),
    ripristina: async (c) => {
      await archivio.salva(c.famiglia.membri); // se non riesce, i dati attuali restano intatti
      ultimoSalvato.current = JSON.stringify(c.famiglia.membri);
      setMembri(c.famiglia.membri); setAttivoId(c.famiglia.attivo); setPrimoAvvio(false);
      cambiaScelte(c.modelli as Scelte); setRegistro(c.consumi as Registro); scrivi(CONSUMI, JSON.stringify(c.consumi));
    },
  });
  const interno = scelte.interno === true;
  const intestazioni = (): Record<string, string> => ({
    "content-type": "application/json",
    ...(chiave.trim() ? { "x-chiave-ia": chiave.trim() } : {}),
    ...(Object.keys(scelte).length ? { "x-modelli": JSON.stringify(scelte) } : {}),
  });

  const modifica = (id: string, f: (m: Membro) => Membro) => setMembri((p) => p.map((m) => (m.id === id ? f(m) : m)));
  // Chi fa parte del piano e della spesa della famiglia: tutto il nucleo o le persone scelte.
  const nucleo = membriDelNucleo(membri);
  const scelti = sceltaPersone || nucleo.length < membri.length;
  const includi = (id: string, incluso: boolean) => modifica(id, (m) => ({ ...m, dati: { ...m.dati, incluso } }));
  const tuttoIlNucleo = () => { setSceltaPersone(false); setMembri((p) => p.map((m) => (m.dati.incluso === false ? { ...m, dati: { ...m.dati, incluso: true } } : m))); };
  const modoFam = modoPasti(membri);
  const scegliModo = (m: ModoPasti) => setMembri((p) => p.map((x) => ({ ...x, dati: { ...x.dati, pastiFamiglia: m } })));
  const agg = <K extends keyof Dati>(campo: K, v: Dati[K]) => modifica(attivo.id, (m) => ({ ...m, dati: { ...m.dati, [campo]: v } }));

  function aggiungi(e: React.FormEvent) {
    e.preventDefault();
    const m = nuovoMembro(nuovoNome || `Persona ${membri.length + 1}`, { ...DATI_INIZIALI, priorita: membri[0]?.dati.priorita ?? "ia", pastiFamiglia: membri[0]?.dati.pastiFamiglia ?? "diversi" });
    setMembri((p) => [...p, m]); setAttivoId(m.id); setNuovoNome(""); setVista("piano"); setConferma(false);
  }
  function rimuovi() {
    if (membri.length < 2) return;
    if (!conferma) { setConferma(true); return; }
    const resto = membri.filter((m) => m.id !== attivo.id);
    setMembri(resto); setAttivoId(resto[0].id); setConferma(false);
  }
  const scegli = (id: string) => { setEditor(null); setAttivoId(id); setConferma(false); setErrore(""); setPresi([]); };

  /** Crea il piano di una persona. Restituisce false se c'è stato un errore. */
  async function creaPer(m: Membro, grezzo?: { piano?: Esito }): Promise<Esito | null> {
    const corpo = costruisciCorpo(m.dati, true);
    setLavoro(m.id);
    try {
      let nuovo: Esito;
      if (interno) {
        // Senza IA: il piano lo compone il software, qui nel browser.
        await new Promise((ok) => setTimeout(ok, 30)); // lascia disegnare «Preparo i piani…»
        const out = creaPianoInterno(corpo);
        if ("errore" in out) { setErrore(`${m.nome}: ${out.errore}`); return null; }
        nuovo = out.esito;
      } else {
        const res = await fetch("/api/piano", { method: "POST", headers: intestazioni(), body: JSON.stringify(corpo) });
        const dati = await res.json();
        if (!res.ok) { setErrore(`${m.nome}: ${dati.errore || "Errore"}`); return null; }
        registra(dati.consumi);
        nuovo = { ...dati, richiesta: corpo } as Esito;
      }
      if (grezzo) grezzo.piano = nuovo; // il piano senza pasti fissi: gli altri non devono ereditare quelli di questa persona
      // I pasti fissi dell'utente entrano nei giorni scelti, poi si rifanno controlli e spesa (senza IA).
      if (m.dati.pastiFissi?.length) nuovo = ricalcolaEsito(nuovo, applicaPastiFissi(nuovo.piano, m.dati.pastiFissi));
      modifica(m.id, (x) => ({ ...x, esito: nuovo, dati: { ...x.dati, storicoPiatti: ricordaPiano(x.dati.storicoPiatti ?? [], nuovo.piano) } }));
      return nuovo;
    } catch { setErrore("Connessione non riuscita."); return null; }
    finally { setLavoro(null); }
  }

  async function crea(tutti: boolean) {
    if (inCorso.current) return;
    if (!interno && !chiave.trim()) { setErrore("Inserisci prima la tua chiave IA, oppure scegli «Solo software interno» in Modelli e consumi."); return; }
    setEditor(null);
    inCorso.current = true; setErrore(""); setPresi([]);
    try {
      const modo = modoPasti(membri);
      if (tutti && modo !== "diversi" && nucleo.length > 1) {
        // Pasti uguali: l'IA prepara un solo piano (sulla persona attiva, se è nel nucleo) e per gli altri si adattano le quantità.
        const rif = nucleo.find((m) => m.id === attivo.id) ?? nucleo[0];
        const grezzo: { piano?: Esito } = {};
        const base = await creaPer(rif, grezzo);
        if (base && grezzo.piano) for (const m of nucleo) {
          if (m.id === rif.id) continue;
          let e = derivaEsito(grezzo.piano, m, modo);
          if (!e) { setErrore(`${m.nome}: controlla i dati del profilo.`); break; }
          // Ognuno ha solo i propri pasti fissi.
          if (m.dati.pastiFissi?.length) e = ricalcolaEsito(e, applicaPastiFissi(e.piano, m.dati.pastiFissi));
          const finale = e;
          modifica(m.id, (x) => ({ ...x, esito: finale }));
        }
      } else for (const m of tutti ? nucleo : [attivo]) if (!(await creaPer(m))) break;
      setVista("piano");
      // Il piano si vede in «Alimentazione»: ci si porta lì, anche se si è partiti da «Pasti».
      vaiA("alimentazione");
      setTimeout(() => document.getElementById("risultato")?.scrollIntoView?.({ behavior: "smooth", block: "start" }), 80);
    } finally { inCorso.current = false; }
  }

  async function cambiaPasto(giorno: number, pasto: number) {
    if (!esito || inCorso.current) return;
    setEditor(null);
    inCorso.current = true; setLavoro("pasto"); setErrore("");
    try {
      if (interno) {
        const out = cambiaPastoInterno(esito, giorno, pasto);
        if ("errore" in out) setErrore(out.errore); else modifica(attivo.id, (m) => ({ ...m, esito: out.esito }));
        return;
      }
      const res = await fetch("/api/sostituisci", {
        method: "POST", headers: intestazioni(), body: JSON.stringify({ richiesta: esito.richiesta, piano: esito.piano, giorno, pasto }),
      });
      const dati = await res.json();
      if (res.ok) registra(dati.consumi);
      if (res.ok) modifica(attivo.id, (m) => ({ ...m, esito: { ...(m.esito as Esito), piano: dati.piano, avvisi: dati.avvisi, spesa: dati.spesa, consumo: sommaConsumo((m.esito as Esito).consumo, dati.consumo) } }));
      else setErrore(dati.errore || "Errore");
    } catch { setErrore("Connessione non riuscita."); }
    finally { setLavoro(null); inCorso.current = false; }
  }

  /** Applica una modifica del piano fatta dall'utente: rifà controlli e spesa nel browser, senza chiamare l'IA. */
  const cambiaPiano = (f: (p: Esito["piano"]) => Esito["piano"]) => {
    if (!esito) return;
    modifica(attivo.id, (m) => (m.esito ? { ...m, esito: ricalcolaEsito(m.esito, f(m.esito.piano)) } : m));
    setEditor(null);
  };
  const salvaPastoUtente = (giorno: number, indice: number | null, pasto: Pasto) =>
    cambiaPiano((p) => (indice === null ? aggiungiPasto(p, giorno, pasto) : sostituisciPastoNelPiano(p, giorno, indice, pasto)));
  const conPiano = nucleo.filter((m) => m.esito);
  const spesaFamiglia = unisciSpesa(conPiano.map((m) => (m.esito as Esito).spesa));
  const cambiaProdotti = (id: string, prodotti: ProdottoSpesa[]) =>
    modifica(id, (m) => ({ ...m, dati: { ...m.dati, prodotti } }));
  // Costo stimato della spesa: del piano di ciascuno e della famiglia.
  const costoAttivo = esito ? riepilogoCosto(esito.piano, budgetDi(d)) : null;
  // I prezzi veri sono fatti di mercato: valgono per tutta la famiglia, qualunque profilo li abbia caricati.
  const prezziTutti = unisciPrezzi(membri.map((m) => m.dati.spese ?? []));
  const realeAttivo = esito ? costoReale(esito.piano, prezziTutti) : null;
  const realeFamiglia = sommaCostiReali(conPiano.map((m) => costoReale((m.esito as Esito).piano, prezziTutti)).filter((x): x is NonNullable<typeof x> => x !== null));
  const costiPersone = conPiano.map((m) => ({ nome: m.nome, r: riepilogoCosto((m.esito as Esito).piano, budgetDi(m.dati)) }));
  const costoFamiglia = sommaCosti(costiPersone.map((c) => c.r));
  // Senza piano la lista funziona lo stesso, con i soli prodotti aggiunti a mano.
  // Cosa si può esportare: i piani e la lista della spesa, di tutta la famiglia oppure solo della persona attiva.
  // La scelta non dipende dalla scheda aperta: i file «piano» e «lista della spesa» contengono sempre tutta la famiglia, se si sceglie così.
  const esportaDi = (quali: Membro[], inFam: boolean): { persone: PersonaEsportata[]; lista?: ListaEsportata } => {
    const conP = quali.filter((m) => m.esito);
    const persone: PersonaEsportata[] = conP.map((m) => {
      const e = m.esito as Esito;
      return { nome: m.nome, piano: e.piano, obiettivo: e.obiettivo, costo: riepilogoCosto(e.piano, budgetDi(m.dati)), avvisi: e.avvisi };
    });
    const prodotti = quali.flatMap((m) => m.dati.prodotti.map((p) => ({ testo: descriviProdotto(p), preso: !!p.preso, ...(inFam ? { di: m.nome } : {}) })));
    const voci = inFam ? unisciSpesa(conP.map((m) => (m.esito as Esito).spesa)) : (conP[0]?.esito as Esito | undefined)?.spesa ?? [];
    const costoF = sommaCosti(conP.map((m) => riepilogoCosto((m.esito as Esito).piano, budgetDi(m.dati))));
    const lista: ListaEsportata | undefined = voci.length || prodotti.length ? {
      titoloVoci: inFam ? `Dai piani di ${conP.map((m) => m.nome).join(", ")}` : `Dal piano di ${quali[0]?.nome ?? ""}`,
      voci, prodotti,
      costo: inFam
        ? (conP.length ? `Totale stimato della famiglia: ${formattaEuro(costoF.settimanale)} a settimana` : undefined)
        : conP[0] ? descriviCosto(riepilogoCosto((conP[0].esito as Esito).piano, budgetDi(conP[0].dati))) : undefined,
    } : undefined;
    return { persone, lista };
  };
  const esportaFamiglia = membri.length > 1 ? esportaDi(nucleo, true) : null;
  const esportaSingolo = esportaDi([attivo], false);
  // Cosa fare di ciò che l'IA ha letto dai file caricati. Si lavora su membriRef per non perdere i file caricati uno dopo l'altro.
  const applica = (id: string, f: (m: Membro) => Membro) => {
    const nuovi = membriRef.current.map((m) => (m.id === id ? f(m) : m));
    membriRef.current = nuovi; setMembri(nuovi);
  };
  const datiDi = (id: string) => (membriRef.current.find((m) => m.id === id) ?? attivo).dati;
  const riceviPiano = (id: string) => (nome: string, r: RisultatoImportazione): string => {
    if (r.tipo !== "piani") return "contenuto non previsto.";
    const nuova = aggiungiPianoEsempio(datiDi(id).pianiEsempio ?? [], nome, r.riassunto, r.piatti);
    if (!nuova) return "non posso aggiungerlo: al massimo 5 piani d'esempio. Togline uno e riprova.";
    applica(id, (m) => ({ ...m, dati: { ...m.dati, pianiEsempio: nuova } }));
    const n = r.piatti?.length ?? 0;
    return n ? `letto: ho riconosciuto ${n} piatti. I prossimi piani li riprenderanno.` : "letto, lo userò come esempio per i prossimi piani (non ho riconosciuto piatti singoli).";
  };
  const riceviSpese = (id: string) => (_nome: string, r: RisultatoImportazione): string => {
    if (r.tipo !== "spese") return "contenuto non previsto.";
    const prezzi = r.spese.map(prezzoDaRiga).filter((x): x is NonNullable<typeof x> => x !== null);
    const scartate = r.spese.length - prezzi.length;
    if (!prezzi.length) return `nessun prezzo utilizzabile${r.spese.length ? ` (${r.spese.length} righe senza peso o importo chiaro, o vendute a pezzi)` : ""}.`;
    const nuova = aggiungiPrezzi(datiDi(id).spese ?? [], prezzi);
    if (!nuova) return "ho troppi prezzi salvati: toglierne qualcuno e riprova.";
    applica(id, (m) => ({ ...m, dati: { ...m.dati, spese: nuova } }));
    return `salvati ${prezzi.length} prezzi${scartate ? ` (${scartate} righe saltate: mancano peso o importo, o sono vendute a pezzi)` : ""}.`;
  };
  /** File di cui non si sa in anticipo il contenuto: l'IA separa piano, prodotti, alimenti e cose da evitare e l'app mette ognuno al suo posto. */
  const riceviAuto = (id: string) => (nome: string, r: RisultatoImportazione): string => {
    if (r.tipo !== "auto") return "contenuto non previsto.";
    const parti: string[] = [];
    let prodotti = datiDi(id).prodotti, alimenti = datiDi(id).alimenti ?? [], piani = datiDi(id).pianiEsempio ?? [], daEvitare = datiDi(id).daEvitare ?? [];
    if (r.piano?.riassunto) {
      const nuova = aggiungiPianoEsempio(piani, nome, r.piano.riassunto, r.piano.piatti);
      if (nuova) { piani = nuova; parti.push(`un piano alimentare (${r.piano.piatti?.length ?? 0} piatti)`); } else parti.push("un piano alimentare, ma ne hai già 5: togline uno");
    }
    let np = 0; for (const x of r.prodotti) { const p = preparaProdotto(x.nome, x.quantita != null ? String(x.quantita) : "", x.unita ?? ""); const n = p ? aggiungiProdotto(prodotti, p) : null; if (!n) continue; prodotti = n; np++; }
    if (np) parti.push(`${np} prodotti`);
    let na = 0; for (const x of r.alimenti) { const a = preparaAlimento(x.nome, x.stagioni); const n = a ? aggiungiAlimento(alimenti, a) : null; if (!n) continue; alimenti = n; na++; }
    if (na) parti.push(`${na} alimenti per l'archivio`);
    let ne = 0; for (const x of r.daEvitare) { const n = aggiungiDaEvitare(daEvitare, x); if (!n) continue; daEvitare = n; ne++; }
    if (ne) parti.push(`${ne} cose da non mangiare`);
    if (!parti.length) return "non ho trovato niente di utile (piani, prodotti, alimenti). Controlla che il file contenga testo leggibile.";
    applica(id, (m) => ({ ...m, dati: { ...m.dati, pianiEsempio: piani, prodotti, alimenti, daEvitare } }));
    return `letto. Ho trovato: ${parti.join(", ")}.`;
  };
  const riceviProdotti = (id: string) => (_nome: string, r: RisultatoImportazione): string => {
    if (r.tipo !== "prodotti") return "contenuto non previsto.";
    let lista = datiDi(id).prodotti, n = 0, pieno = false;
    for (const x of r.prodotti) {
      const p = preparaProdotto(x.nome, x.quantita != null ? String(x.quantita) : "", x.unita ?? "");
      if (!p) continue;
      const nuova = aggiungiProdotto(lista, p);
      if (!nuova) { pieno = true; break; }
      lista = nuova; n++;
    }
    applica(id, (m) => ({ ...m, dati: { ...m.dati, prodotti: lista } }));
    return `${n === 0 ? "nessun prodotto trovato" : n === 1 ? "aggiunto 1 prodotto" : `aggiunti ${n} prodotti`}${pieno ? " (la lista è piena)" : ""}.`;
  };
  const riceviAlimenti = (id: string) => (_nome: string, r: RisultatoImportazione): string => {
    if (r.tipo !== "alimenti") return "contenuto non previsto.";
    let lista = datiDi(id).alimenti ?? [], n = 0, pieno = false;
    for (const x of r.alimenti) {
      const a = preparaAlimento(x.nome, x.stagioni);
      if (!a) continue;
      const nuova = aggiungiAlimento(lista, a);
      if (!nuova) { pieno = true; break; }
      lista = nuova; n++;
    }
    applica(id, (m) => ({ ...m, dati: { ...m.dati, alimenti: lista } }));
    return `${n === 0 ? "nessun alimento trovato" : n === 1 ? "aggiunto 1 alimento" : `aggiunti ${n} alimenti`} all'archivio${pieno ? " (l'archivio è pieno)" : ""}.`;
  };
  /** Apre una sezione e porta alla lista scelta. */
  const vaiAElenco = (sez: Sezione, id: string) => { vaiA(sez); setTimeout(() => document.getElementById(id)?.scrollIntoView?.({ behavior: "smooth", block: "start" }), 120); };
  const haChiave = chiave.trim().length > 0;
  const occupato = lavoro !== null;

  const vistaSpesa = vista === "famiglia" ? "famiglia" : "spesa";
  // Lista della spesa (sta in «Dispensa»): ingredienti del piano della persona o di tutta la famiglia.
  const spesaBlocco = (
    <>
    {vistaSpesa === "famiglia" && conPiano.length === 0 && <p className="macro">{nucleo.length === 0 ? "Nessuna persona selezionata." : "Le persone incluse non hanno ancora un piano: la lista mostra solo i prodotti aggiunti a mano."}</p>}
    {vistaSpesa === "famiglia" && conPiano.length > 0 && (
      <div className="scheda">
        {conPiano.map((m) => (
          <div className="macro" key={m.id}><b>{m.nome}</b>: {(m.esito as Esito).obiettivo.kcal} kcal al giorno, {(m.esito as Esito).avvisi.filter((a) => a.gravita !== "info").length} avvisi</div>
        ))}
      </div>
    )}

    {(
      <ListaSpesa
        famiglia={vistaSpesa === "famiglia"}
        voci={vistaSpesa === "famiglia" ? spesaFamiglia : esito?.spesa ?? []}
        titoloVoci={vistaSpesa === "famiglia" ? `Dai piani di ${conPiano.map((m) => m.nome).join(", ")}` : `Dal piano di ${attivo.nome}`}
        costo={vistaSpesa === "famiglia"
          ? (conPiano.length > 0 && <><CostoFamiglia righe={costiPersone.map((c) => ({ nome: c.nome, settimanale: c.r.settimanale }))} totale={costoFamiglia} />{realeFamiglia && <CostoRealeRiga c={realeFamiglia} stima={costoFamiglia.settimanale} />}</>)
          : (costoAttivo && <><CostoSpesa r={costoAttivo} />{realeAttivo && <CostoRealeRiga c={realeAttivo} stima={costoAttivo.settimanale} />}</>)}
        totaleTesto={vistaSpesa === "famiglia" ? (conPiano.length > 0 ? formattaEuro(costoFamiglia.settimanale) : undefined) : (costoAttivo ? formattaEuro(costoAttivo.totale) : undefined)}
        persone={(vistaSpesa === "famiglia" ? nucleo : membri).map((m) => ({ id: m.id, nome: m.nome, prodotti: m.dati.prodotti }))}
        attivoId={vistaSpesa === "famiglia" && !nucleo.some((m) => m.id === attivo.id) ? nucleo[0]?.id ?? attivo.id : attivo.id} cambia={cambiaProdotti} presi={presi} setPresi={setPresi} senzaProdotti
      />
    )}
    </>
  );

  // Azioni per creare i piani: stesse in «Alimentazione» e «Pasti».
  const azioniCrea = (
    <div className="crea">
      <label className="spunta" style={{ alignSelf: "flex-start" }}>
        <input type="checkbox" checked={interno} onChange={(e) => cambiaScelte({ ...scelte, interno: e.target.checked })} />
        Solo software interno (IA spenta)
      </label>
      {membri.length > 1 && <ScegliPasti id="crea" modo={modoFam} cambia={scegliModo} />}
      <button className="invio" disabled={occupato || d.pasti.length === 0}>
        {lavoro === attivo.id ? "Preparo il piano…" : `Crea il piano per ${attivo.nome}`}
      </button>
      {membri.length > 1 && (
        <button type="button" className="invio sec" disabled={occupato || nucleo.length === 0 || nucleo.some((m) => m.dati.pasti.length === 0)} onClick={() => crea(true)}>
          {occupato && lavoro !== "pasto" ? "Preparo i piani…" : scelti ? `Crea i piani per le persone scelte (${nucleo.length})` : "Crea i piani per tutta la famiglia"}
        </button>
      )}
      {errore && <p className="avviso grave" role="alert">{errore}</p>}
    </div>
  );

  if (pronto && primoAvvio) {
    return (
      <main>
        <h1>{NOME_APP}</h1>
        {testa}
        {erroreArchivio && <p className="avviso attenzione" role="alert">{erroreArchivio}</p>}
        <form onSubmit={(e) => {
          e.preventDefault();
          modifica(attivo.id, (m) => ({ ...m, nome: primoNome.trim() || "Persona" }));
          setPrimoAvvio(false);
        }}>
          <fieldset><legend>Chi sei?</legend>
            <label>Come ti chiami? <input value={primoNome} required maxLength={30} autoFocus onChange={(e) => setPrimoNome(e.target.value)} /></label>
            <p className="macro">È il nome della prima persona del piano. Potrai aggiungerne altre e cambiare i nomi quando vuoi.</p>
            <button className="invio">Continua</button>
          </fieldset>
        </form>
      </main>
    );
  }

  return (
    <main className="app">
      <header className="testata">
        <h1>{NOME_APP}</h1>
        <p>Piano alimentare per te e per la tua famiglia: lo prepara l'intelligenza artificiale, lo controlla il sistema.</p>
      </header>
      {erroreArchivio && <p className="avviso attenzione" role="alert">{erroreArchivio}</p>}
      {avvisoArchivio && <p className="avviso attenzione" role="alert">{avvisoArchivio}</p>}
      {inChiaro && <p className="avviso attenzione" role="alert">Questo browser non permette di cifrare i dati: restano in chiaro su questo dispositivo. Usa un browser aggiornato e una pagina sicura (https).</p>}

      <div className="corpo">
      <BarraSezioni attiva={sezione} scegli={vaiA} />
      <div className="contenuto">
      {membri.length > 1 && sezione !== "profili" && (
        <div className="persona-attiva" role="group" aria-label="Persona">
          <span className="macro">Persona:</span>
          <div className="chips">
            {membri.map((m) => (
              <button type="button" key={m.id} className={`chip ${m.id === attivo.id ? "on" : ""}`} aria-pressed={m.id === attivo.id}
                onClick={() => scegli(m.id)}>{m.nome}{m.esito ? " ✓" : ""}</button>
            ))}
          </div>
        </div>
      )}
      <div id="pannello-sezione" role="tabpanel" aria-labelledby={`sez-${sezione}`}>

      {sezione === "alimentazione" && (<>
      {(
        <section id="risultato">
          <div className="schede" role="group" aria-label="Piano e lista della spesa">
            <button className="on" aria-pressed="true">Piano</button>
            <button onClick={() => { setVista("spesa"); vaiA("archivio"); }}>Lista della spesa</button>
            {membri.length > 1 && <button onClick={() => { setVista("famiglia"); vaiA("archivio"); }}>Spesa famiglia</button>}
          </div>

          {esito && (<>
            <div className="scheda">
              <b>{attivo.nome}: {esito.obiettivo.kcal} kcal al giorno</b> {esito.calorieAutomatiche ? "(calcolate)" : "(scelte da te)"}
              <div className="macro">Proteine {esito.obiettivo.proteineG} g · Carboidrati {esito.obiettivo.carboidratiG} g · Grassi {esito.obiettivo.grassiG} g</div>
              {esito.consumo && <div className="macro">Token usati: {esito.consumo.input.toLocaleString("it-IT")} in ingresso, {esito.consumo.output.toLocaleString("it-IT")} in uscita</div>}
            </div>
            {costoAttivo && <CostoSpesa r={costoAttivo} />}
            {esito.avvisi.map((a, i) => <div key={i} className={`avviso ${a.gravita}`}>{a.testo}</div>)}
          </>)}

          {!esito && (
            <div className="vuoto">
              <h3>Il piano di {attivo.nome} non è ancora pronto</h3>
              {lavoro === attivo.id ? <p>Sto preparando il piano: ci vuole qualche istante.</p> : (<>
                <p>Il piano alimentare compare qui appena lo crei. Per crearlo servono tre cose:</p>
                <ul className="passi">
                  <li className={haChiave || interno ? "fatto-ok" : ""}><span aria-hidden="true">{haChiave || interno ? "✓" : "○"}</span> <span className="t">{interno ? "Software interno (senza IA)" : "La tua chiave IA, oppure il software interno"}</span> <button type="button" className="sec pic" onClick={() => vaiA("modelli")}>Modelli e consumi</button></li>
                  <li className={riep ? "fatto-ok" : ""}><span aria-hidden="true">{riep ? "✓" : "○"}</span> <span className="t">I dati di {attivo.nome}: età (da 14 anni), peso e altezza</span> <button type="button" className="sec pic" onClick={() => vaiA("profili")}>Profili e famiglia</button></li>
                  <li className={d.pasti.length > 0 ? "fatto-ok" : ""}><span aria-hidden="true">{d.pasti.length > 0 ? "✓" : "○"}</span> <span className="t">Almeno un pasto scelto</span> <button type="button" className="sec pic" onClick={() => vaiA("pasti")}>Pasti</button></li>
                </ul>
                <p>Quando è tutto pronto, vai in «Pasti» e premi «Crea il piano».</p>
                <button type="button" onClick={() => vaiA("pasti")}>Vai a Pasti</button>
              </>)}
            </div>
          )}
          {esito?.piano.giorni.map((g, gi) => (
            <div className="scheda" key={gi}>
              <h3>{g.nome}</h3>
              {g.pasti.map((p, pi) => (
                editor && editor.giorno === gi && editor.indice === pi ? (
                  <EditorPasto key={`${pi}-${p.nome}`} nuovo={false} tipoModificabile={false} iniziale={daPasto(p)}
                    salva={(x) => salvaPastoUtente(gi, pi, x)} annulla={() => setEditor(null)}
                    togli={p.manuale ? () => cambiaPiano((pp) => togliPastoDelUtente(pp, gi, pi)) : undefined} />
                ) : (
                <div className="pasto" key={pi}>
                  <b>{p.tipo}: {p.nome}</b>{p.manuale && <span className="tuo" title="Scritto o modificato da te">tuo</span>}
                  <div className="macro">{p.kcal} kcal · P {p.proteine} · C {p.carboidrati} · G {p.grassi} · {p.minuti} min · {p.costoEuro} €</div>
                  <div>{p.ingredienti.map((x) => `${x.nome} ${x.grammi} g`).join(", ")}</div>
                  {p.procedimento && <small>{p.procedimento}</small>}
                  <div className="riga">
                    <button type="button" className="sec pic" disabled={occupato} onClick={() => cambiaPasto(gi, pi)}>
                      {lavoro === "pasto" ? "Cerco…" : "Cambia pasto"}
                    </button>
                    <button type="button" className="sec pic" disabled={occupato} onClick={() => setEditor({ giorno: gi, indice: pi })}>Modifica</button>
                  </div>
                </div>
                )
              ))}
              {editor && editor.giorno === gi && editor.indice === null
                ? <EditorPasto nuovo tipoModificabile iniziale={pastoVuoto(tipoProposto(esito.piano, gi))}
                    salva={(x) => salvaPastoUtente(gi, null, x)} annulla={() => setEditor(null)} />
                : <div><button type="button" className="sec pic" disabled={occupato} onClick={() => setEditor({ giorno: gi, indice: null })}>Aggiungi un pasto</button></div>}
            </div>
          ))}

          <Esporta nomeApp={NOME_APP} nomeAttivo={attivo.nome} singolo={esportaSingolo} famiglia={esportaFamiglia} preferisciFamiglia={nucleo.length > 1} />
          <p className="nota"><i>Indicazioni generali, non sostituiscono il parere di medico o dietista.</i></p>
        </section>
      )}
        {tastoSalva}
      </>)}

      {sezione === "pasti" && (<>
      <PrioritaFonti valore={membri[0]?.dati.priorita ?? "ia"}
        cambia={(p) => setMembri((prec) => prec.map((x) => ({ ...x, dati: { ...x.dati, priorita: p } })))} />
        <form onSubmit={(e) => { e.preventDefault(); crea(false); }}>
        <fieldset><legend>Quali pasti</legend>
          <p className="macro">Il piano parte da lunedì: con 7 giorni copre tutta la settimana.</p>
          <Spunte voci={TIPI_PASTO} scelte={d.pasti} cambia={(v) => {
            // Se l'utente aveva scelto la distribuzione, cambiando i pasti si riparte dai valori di partenza per i nuovi.
            const ordinati = TIPI_PASTO.filter((t) => v.includes(t));
            modifica(attivo.id, (m) => ({ ...m, dati: { ...m.dati, pasti: v, riparto: Object.keys(m.dati.riparto).length ? inTesto(ripartoPredefinito(ordinati)) : {} } }));
          }} />
          <RipartoPasti tipi={TIPI_PASTO.filter((t) => d.pasti.includes(t))} riparto={d.riparto ?? {}}
            cambia={(r) => agg("riparto", r)} kcalGiorno={riep?.obiettivo.kcal} />
        </fieldset>
        <fieldset><legend>Giorni, tempo e costo</legend>
          <div className="riga">
            <label>Giorni del piano
              <select id="giorni" value={String(giorniValidi(d.giorni))} onChange={(e) => agg("giorni", e.target.value)}>
                {[1, 2, 3, 4, 5, 6, 7].map((n) => <option key={n} value={n}>{n === 7 ? "7 (settimana intera)" : n}</option>)}
              </select>
            </label>
            <label>Minuti per pasto <input type="number" inputMode="numeric" value={d.minuti} onChange={(e) => agg("minuti", e.target.value)} /></label>
            <label>Budget settimanale (€) <input type="number" inputMode="numeric" value={d.budget} onChange={(e) => agg("budget", e.target.value)} /></label>
          </div>
        </fieldset>
        <fieldset><legend>Quante volte a settimana</legend>
          <label>Formato alimento:volte (es. pesce:3, legumi:4) <input value={d.frequenze} onChange={(e) => agg("frequenze", e.target.value)} /></label>
          <label className="spunta"><input type="checkbox" checked={!!d.frequenzeTassative} onChange={(e) => agg("frequenzeTassative", e.target.checked)} />Tassativo: le frequenze indicate devono essere rispettate</label>
          {d.frequenzeTassative && !d.frequenze.trim() && <p className="macro">Scrivi almeno un alimento con le volte (es. pesce:3) perché l'obbligo abbia effetto.</p>}
        </fieldset>
        {azioniCrea}
        {tastoSalva}
        </form>
        <fieldset id="elenco-fissi"><legend>I miei pasti fissi</legend>
          <p className="macro">Pasti scritti da te, catalogati per tipo. Scegli in quali giorni mangiarli: il piano li userà al posto di quelli proposti.</p>
          <PastiFissi fissi={d.pastiFissi ?? []} cambia={(v) => agg("pastiFissi", v)}
            applica={esito ? () => cambiaPiano((p) => applicaPastiFissi(p, d.pastiFissi ?? [])) : undefined} />
        </fieldset>
      </>)}

      {sezione === "archivio" && (<>
        {membri.length > 1 && <ScegliPersone id="dispensa" membri={membri} scelti={scelti} setScelti={setSceltaPersone} cambia={includi} tutti={tuttoIlNucleo} />}
        <RiepilogoListe nome={attivo.nome} voci={[
          { etichetta: "alimenti in archivio", n: (d.alimenti ?? []).length, vai: () => vaiAElenco("archivio", "elenco-alimenti"), aiuto: "Aggiungi gli alimenti che usi" },
          { etichetta: "prodotti della spesa", n: d.prodotti.length, vai: () => vaiAElenco("archivio", "elenco-prodotti"), aiuto: "Scrivi cosa ti serve" },
          { etichetta: "prezzi reali", n: (d.spese ?? []).length, vai: () => vaiAElenco("archivio", "elenco-spese"), aiuto: "Carica uno scontrino" },
          { etichetta: "piatti miei", n: tuttiIPiatti(d.pianiEsempio ?? []).length, vai: () => vaiAElenco("profili", "elenco-piatti"), aiuto: "Carica un piano o scrivili" },
          { etichetta: "pasti fissi", n: (d.pastiFissi ?? []).length, vai: () => vaiAElenco("pasti", "elenco-fissi"), aiuto: "Aggiungi i tuoi pasti" },
          { etichetta: "cose da non mangiare", n: (d.daEvitare ?? []).length, vai: () => vaiAElenco("profili", "elenco-evitare"), aiuto: "Elenca ciò che eviti" },
        ]} />
        <fieldset><legend>Cerca alimenti e ricette</legend>
          <RicercaWeb diStagione={[...stagioneOra.frutta, ...stagioneOra.verdura]}
            aggiungiProdotto={(nome) => {
              const p = preparaProdotto(nome, "", "");
              const nuova = p ? aggiungiProdotto(attivo.dati.prodotti, p) : null;
              if (!nuova) return `La lista è piena: al massimo ${MAX_PRODOTTI} prodotti per persona.`;
              cambiaProdotti(attivo.id, nuova); return `Aggiunto alla lista della spesa di ${attivo.nome}.`;
            }}
            aggiungiAlimento={(nome, stagioni) => {
              const a = preparaAlimento(nome, stagioni);
              const nuova = a ? aggiungiAlimento(d.alimenti ?? [], a) : null;
              if (!nuova) return "L'archivio è pieno.";
              agg("alimenti", nuova); return `«${a?.nome}» è nell'archivio alimenti di ${attivo.nome}.`;
            }} />
        </fieldset>
        <fieldset id="lista-spesa"><legend>Lista della spesa</legend>
          {membri.length > 1 && (
            <div className="schede" role="group" aria-label="Per chi è la lista">
              <button className={vistaSpesa === "spesa" ? "on" : ""} aria-pressed={vistaSpesa === "spesa"} onClick={() => setVista("spesa")}>Solo {attivo.nome}</button>
              <button className={vistaSpesa === "famiglia" ? "on" : ""} aria-pressed={vistaSpesa === "famiglia"} onClick={() => setVista("famiglia")}>Tutta la famiglia</button>
            </div>
          )}
          {spesaBlocco}
        </fieldset>
        <fieldset id="elenco-prodotti"><legend>I tuoi prodotti ({attivo.nome})</legend>
          <p className="macro">Prodotti che vuoi nella lista della spesa oltre agli ingredienti del piano (caffè, detersivo, latte…). Restano salvati finché non li togli.</p>
          <CaricaFile tipo="prodotti" titolo="Carica una lista di prodotti che già hai"
            aiuto="Carica una lista della spesa o un elenco di prodotti: l'IA lo legge e aggiunge i prodotti qui sotto."
            intestazioni={intestazioni} haChiave={haChiave} registra={registra} ricevi={riceviProdotti(attivo.id)} />
          <ListaSpesa famiglia={false} voci={[]} titoloVoci="" persone={membri.map((m) => ({ id: m.id, nome: m.nome, prodotti: m.dati.prodotti }))}
            attivoId={attivo.id} cambia={cambiaProdotti} presi={presi} setPresi={setPresi} />
        </fieldset>
        <fieldset id="elenco-spese"><legend>Le tue spese reali ({attivo.nome})</legend>
          <CaricaFile tipo="spese" titolo="Carica scontrini o liste delle spese"
            aiuto="Carica uno scontrino (foto PNG o PDF), un estratto del supermercato o un foglio con le tue spese: l'IA legge prodotto, quantità e importo, e l'app calcola il costo reale dei piani con i tuoi prezzi."
            intestazioni={intestazioni} haChiave={haChiave} registra={registra} ricevi={riceviSpese(attivo.id)} />
          <SpeseReali prezzi={d.spese ?? []} cambia={(v) => agg("spese", v)} nome={attivo.nome} />
        </fieldset>
        <fieldset><legend>Cosa hai in casa</legend>
          <label>Ingredienti disponibili (anche in frase, es. «due uova e 150 g di yogurt greco») <input value={d.ingredienti} onChange={(e) => agg("ingredienti", e.target.value)} /></label>
          <div><button type="button" className="sec pic" disabled={occupato || !d.ingredienti.trim()} onClick={interpretaIngredienti}>
            {lavoro === "estrai" ? "Leggo…" : "Interpreta con l'IA"}
          </button></div>
        </fieldset>
        <fieldset><legend>Stagione e zona d'Italia</legend>
          <label className="spunta"><input type="checkbox" checked={!!d.soloStagione} onChange={(e) => agg("soloStagione", e.target.checked)} />Solo prodotti di stagione (frutta e verdura)</label>
          <div className="riga">
            <label>Stagione
              <select id="stagione" value={d.stagione ?? ""} disabled={!d.soloStagione} onChange={(e) => agg("stagione", e.target.value)}>
                <option value="">Quella di oggi ({stagioneCorrente()})</option>
                {STAGIONI.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </label>
            <label>Zona d'Italia
              <select id="zona" value={d.zona ?? ""} disabled={!d.soloStagione} onChange={(e) => agg("zona", e.target.value)}>
                <option value="">Tutta Italia</option>
                {ZONE.map((z) => <option key={z} value={z}>{NOME_ZONA[z]}</option>)}
              </select>
            </label>
          </div>
        </fieldset>
        <ArchivioAlimenti alimenti={d.alimenti ?? []} cambia={(a) => agg("alimenti", a)} />
        <CaricaFile tipo="alimenti" titolo={`Carica un archivio di alimenti (${attivo.nome})`}
          aiuto="Carica un elenco di alimenti (con la stagione, se la indichi): l'IA li legge e li aggiunge all'archivio, da usare per creare i pasti."
          intestazioni={intestazioni} haChiave={haChiave} registra={registra} ricevi={riceviAlimenti(attivo.id)} />
        {tastoSalva}
      </>)}

      {sezione === "profili" && (<>
      {testa}
      <fieldset><legend>Famiglia</legend>
        <div className="chips" role="tablist" aria-label="Persone">
          {membri.map((m) => (
            <button type="button" key={m.id} role="tab" aria-selected={m.id === attivo.id} className={`chip ${m.id === attivo.id ? "on" : ""}`}
              onClick={() => scegli(m.id)}>{m.nome}{m.esito ? " ✓" : ""}</button>
          ))}
        </div>
        <form className="riga aggiungi" onSubmit={aggiungi}>
          <label>Aggiungi una persona <input value={nuovoNome} maxLength={30} onChange={(e) => setNuovoNome(e.target.value)} placeholder="Nome" /></label>
          <button className="sec" type="submit">Aggiungi</button>
        </form>
        <p className="macro">{archivio.condiviso ? "I dati sono condivisi con le persone della tua famiglia che hanno un accesso." : "I dati restano su questo dispositivo."} Ogni persona ha il proprio profilo, la propria alimentazione e il proprio piano.</p>
      </fieldset>

        <div>
        <fieldset><legend>Profilo di {attivo.nome}</legend>
          <label>Nome <input value={attivo.nome} maxLength={30} onChange={(e) => modifica(attivo.id, (m) => ({ ...m, nome: e.target.value }))} /></label>
          <div className="riga">
            <label>Sesso <Scelta id="sesso" valore={d.sesso} opzioni={["uomo", "donna"]} cambia={(v) => agg("sesso", v)} /></label>
            <label>Età <input type="number" inputMode="numeric" required min={14} value={d.eta} onChange={(e) => agg("eta", e.target.value)} /></label>
            <label>Peso (kg) <input type="number" step="0.1" inputMode="decimal" required value={d.peso} onChange={(e) => agg("peso", e.target.value)} /></label>
            <label>Altezza (cm) <input type="number" inputMode="numeric" required value={d.altezza} onChange={(e) => agg("altezza", e.target.value)} /></label>
          </div>
          <p className="macro">Il calcolo vale dai 14 anni. Per bambini e ragazzi più giovani chiedi al pediatra.</p>
          <div className="riga">
            <label>Attività <Scelta id="att" valore={d.attivita} opzioni={ATTIVITA} cambia={(v) => agg("attivita", v)} /></label>
            <label>Obiettivo <Scelta id="obi" valore={d.obiettivo} opzioni={OBIETTIVI} cambia={(v) => agg("obiettivo", v)} /></label>
          </div>
          <label>Calorie decise da te (vuoto = calcolo automatico) <input type="number" inputMode="numeric" value={d.kcal} onChange={(e) => agg("kcal", e.target.value)} /></label>
          {riep ? (
            <div className="scheda" aria-live="polite">
              <b>Fabbisogno di {attivo.nome}: {riep.obiettivo.kcal.toLocaleString("it-IT")} kcal al giorno</b> {riep.automatico ? "(calcolate)" : "(scelte da te)"}
              <div className="macro">Metabolismo basale {riep.basale.toLocaleString("it-IT")} kcal · Proteine {riep.obiettivo.proteineG} g · Carboidrati {riep.obiettivo.carboidratiG} g · Grassi {riep.obiettivo.grassiG} g</div>
              {riep.limiteProteineG && <div className="macro">Limite di proteine per la tua condizione: {riep.limiteProteineG} g al giorno</div>}
            </div>
          ) : <p className="macro">Compila età, peso e altezza per vedere il fabbisogno.</p>}
        </fieldset>
        </div>
        <fieldset><legend>Alimentazione e salute di {attivo.nome}</legend>
          <label>Tipo di alimentazione <Scelta id="ali" valore={d.alimentazione} opzioni={ALIMENTAZIONI} cambia={(v) => agg("alimentazione", v)} /></label>
          <p className="macro">Condizioni di salute (facoltative)</p>
          <Spunte voci={PATOLOGIE} scelte={d.patologie} cambia={(v) => agg("patologie", v)} />
          <label>Esigenze particolari (sport, lavoro, turni…) <input maxLength={300} value={d.esigenze} onChange={(e) => agg("esigenze", e.target.value)} /></label>
        </fieldset>
        <fieldset><legend>I file di {attivo.nome}</legend>
          <CaricaFile tipo="auto" titolo={`Carica i tuoi file (${attivo.nome})`}
            aiuto="Carica quello che hai: piani alimentari, liste della spesa, elenchi di alimenti o di cose che non mangi. L'IA capisce da sola cosa contiene ogni file e lo mette al suo posto."
            intestazioni={intestazioni} haChiave={haChiave} registra={registra} ricevi={riceviAuto(attivo.id)} />
        </fieldset>
        <fieldset id="elenco-evitare"><legend>Cosa {attivo.nome} non vuole mangiare</legend>
          <DaEvitare nome={attivo.nome} elenco={d.daEvitare ?? []} cambia={(v) => agg("daEvitare", v)} />
        </fieldset>
          <CaricaFile tipo="piani" titolo={`Carica i piani di alimentazione che già hai (${attivo.nome})`}
            aiuto="Carica i piani alimentari che già possiedi: l'IA li legge e li prende ad esempio per creare i nuovi, senza copiarli."
            intestazioni={intestazioni} haChiave={haChiave} registra={registra} ricevi={riceviPiano(attivo.id)} />
          <PianiEsempio piani={(d.pianiEsempio ?? []).filter((p) => p.id !== "piatti-miei")} togli={(id) => modifica(attivo.id, (m) => ({ ...m, dati: { ...m.dati, pianiEsempio: togliPianoEsempio(m.dati.pianiEsempio ?? [], id) } }))} />
          <PiattiMiei piani={d.pianiEsempio ?? []} cambia={(l) => agg("pianiEsempio", l)} />
        {membri.length > 1 && (
          <button type="button" className="invio sec" style={{ marginTop: 8 }} onClick={rimuovi}>
            {conferma ? `Conferma: rimuovi ${attivo.nome}` : `Rimuovi ${attivo.nome}`}
          </button>
        )}
        {tastoSalva}
      </>)}

      {sezione === "modelli" && (<>
      <fieldset><legend>Chiave IA</legend>
        <label>La tua chiave API Anthropic
          <input type="password" autoComplete="off" value={chiave} onChange={(e) => { setChiave(e.target.value); setEsitoChiave(""); }} placeholder="sk-ant-…" />
        </label>
        <div className="riga">
          <button type="button" className="sec pic" onClick={salvaChiave} disabled={!chiave.trim() || chiave.trim() === salvata}>Salva chiave</button>
          <button type="button" className="sec pic" onClick={rimuoviChiave} disabled={!salvata && !chiave}>Rimuovi</button>
        </div>
        <p className="macro" role="status">
          {esitoChiave || (salvata && chiave.trim() === salvata ? "Chiave salvata, cifrata, su questo dispositivo." : chiave.trim() ? "Chiave non ancora salvata: premi «Salva chiave» per ritrovarla la prossima volta." : "Nessuna chiave salvata.")}
        </p>
        {!memoriaOk && <p className="avviso attenzione" role="alert">Questo browser non permette di ricordare la chiave (navigazione privata o dati bloccati): dovrai riscriverla ogni volta.</p>}
        <p className="macro">La chiave resta nel tuo browser, cifrata, e viene inviata solo per creare il piano. Non viene salvata sul server.
          Puoi crearla su console.anthropic.com.</p>
      </fieldset>
      <PannelloBackup b={backup} />

      <PannelloIA scelte={scelte} cambia={cambiaScelte} registro={registro} azzera={azzeraConsumi} />
      <details className="scheda info-dati">
        <summary>Dove sono i tuoi dati e quanto sono al sicuro</summary>
        <p className="macro"><b>Dove sono i dati.</b> {archivio.condiviso ? "Sono condivisi con le persone della tua famiglia che hanno un accesso." : "Restano su questo dispositivo."} Si cancellano solo se lo decidi tu.</p>
        <p className="macro"><b>Sicurezza.</b> I dati personali e la chiave IA si conservano cifrati{inChiaro ? ", ma questo browser non permette di cifrare: restano in chiaro su questo dispositivo" : ""}. La chiave IA non viene mai salvata sul server né nel repository.</p>
        <p className="macro"><b>Memoria del browser.</b> {memoriaOk ? "Disponibile: piani, archivi e prodotti restano anche dopo la chiusura." : "Non disponibile (navigazione privata o dati bloccati): alla chiusura si perdono."}</p>
        <p className="macro"><b>File caricati.</b> Excel, Word, testo, PDF, JSON, Markdown e PNG vengono letti dall'IA con la tua chiave e non vengono salvati: resta solo ciò che ne ricava, che puoi rivedere e togliere nelle rispettive sezioni.</p>
      </details>
        {tastoSalva}
      </>)}

      </div>
      </div>
      </div>
    </main>
  );
}
