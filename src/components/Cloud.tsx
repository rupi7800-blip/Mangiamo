"use client";
import { NOME_APP } from "@/lib/config";
import { useEffect, useMemo, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";
import { archivioOnline, type Archivio } from "@/lib/archivio";

type Famiglia = { id: string; nome: string; codice_invito: string; ruolo: string };
type Membro = { utente_id: string; nome: string | null; ruolo: string; sono_io: boolean };

function messaggio(e: unknown): string {
  const t = String((e as { message?: string })?.message ?? e);
  if (/Invalid login/i.test(t)) return "Email o password non corrette.";
  if (/already registered|already been registered/i.test(t)) return "Questa email ha già un accesso: usa Accedi.";
  if (/Password should be/i.test(t)) return "La password deve avere almeno 8 caratteri.";
  if (/Email not confirmed/i.test(t)) return "Conferma prima l'email: controlla la posta.";
  if (/rate limit/i.test(t)) return "Troppi tentativi: riprova tra qualche minuto.";
  if (/Codice di invito non valido|massimo di persone|Nome della famiglia/i.test(t)) return t.replace(/^.*?:\s*/, "");
  return "Operazione non riuscita. Riprova.";
}

function Accesso() {
  const [nuovo, setNuovo] = useState(false);
  const [email, setEmail] = useState("");
  const [pw, setPw] = useState("");
  const [msg, setMsg] = useState("");
  const [lavoro, setLavoro] = useState(false);

  async function invia(e: React.FormEvent) {
    e.preventDefault(); if (!supabase) return;
    setLavoro(true); setMsg("");
    try {
      if (nuovo) {
        const { data, error } = await supabase.auth.signUp({ email: email.trim(), password: pw });
        if (error) throw error;
        if (!data.session) setMsg("Ti abbiamo scritto: apri il messaggio e conferma l'email, poi accedi.");
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password: pw });
        if (error) throw error;
      }
    } catch (x) { setMsg(messaggio(x)); }
    setLavoro(false);
  }

  return (
    <form onSubmit={invia}>
      <fieldset><legend>{nuovo ? "Crea il tuo accesso" : "Accedi"}</legend>
        <label>Email <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label>Password <input type="password" autoComplete={nuovo ? "new-password" : "current-password"} minLength={8} required value={pw} onChange={(e) => setPw(e.target.value)} /></label>
        <button className="invio" disabled={lavoro}>{nuovo ? "Crea accesso" : "Accedi"}</button>
        <button type="button" className="invio sec" style={{ marginTop: 8 }} onClick={() => { setNuovo(!nuovo); setMsg(""); }}>
          {nuovo ? "Ho già un accesso" : "Non ho un accesso: creane uno"}
        </button>
        {msg && <p className="avviso info" role="status">{msg}</p>}
      </fieldset>
    </form>
  );
}

/** Una riga con un campo di testo e un pulsante, per chiedere o cambiare un nome. */
function ChiediNome({ etichetta, iniziale, invia, annulla, bottone = "Salva" }: {
  etichetta: string; iniziale: string; invia: (n: string) => Promise<string | null>; annulla?: () => void; bottone?: string;
}) {
  const [nome, setNome] = useState(iniziale);
  const [msg, setMsg] = useState("");
  const [lavoro, setLavoro] = useState(false);
  return (
    <form onSubmit={async (e) => {
      e.preventDefault(); setLavoro(true); setMsg("");
      const err = await invia(nome.trim()); setLavoro(false);
      if (err) setMsg(err);
    }}>
      <label>{etichetta} <input value={nome} required maxLength={40} autoFocus onChange={(e) => setNome(e.target.value)} /></label>
      <div className="riga">
        <button className="sec pic" disabled={lavoro || !nome.trim()}>{bottone}</button>
        {annulla && <button type="button" className="sec pic" onClick={annulla}>Annulla</button>}
      </div>
      {msg && <p className="avviso grave" role="alert">{msg}</p>}
    </form>
  );
}

function ScegliFamiglia({ elenco, scegli, ricarica }: { elenco: Famiglia[]; scegli: (f: Famiglia) => void; ricarica: () => void }) {
  const [nome, setNome] = useState("");
  const [codice, setCodice] = useState("");
  const [msg, setMsg] = useState("");
  const [lavoro, setLavoro] = useState(false);

  async function esegui(f: () => PromiseLike<{ error: unknown }>) {
    setLavoro(true); setMsg("");
    const { error } = await f();
    setLavoro(false);
    if (error) setMsg(messaggio(error)); else ricarica();
  }

  return (
    <>
      {elenco.length > 0 && (
        <fieldset><legend>Le tue famiglie</legend>
          <div className="chips">{elenco.map((f) => <button key={f.id} className="chip" onClick={() => scegli(f)}>{f.nome}</button>)}</div>
        </fieldset>
      )}
      <fieldset><legend>Crea una famiglia</legend>
        <label>Nome della famiglia <input value={nome} maxLength={60} onChange={(e) => setNome(e.target.value)} placeholder="es. Famiglia Rossi" /></label>
        <button className="invio" disabled={lavoro || !nome.trim()} onClick={() => esegui(() => supabase!.rpc("crea_famiglia", { p_nome: nome }))}>Crea la famiglia</button>
        <p className="macro">Avrai un codice di invito da dare alle altre persone.</p>
      </fieldset>
      <fieldset><legend>Entra in una famiglia</legend>
        <label>Codice di invito <input value={codice} maxLength={20} autoCapitalize="characters" onChange={(e) => setCodice(e.target.value)} /></label>
        <button className="invio sec" disabled={lavoro || !codice.trim()} onClick={() => esegui(() => supabase!.rpc("unisciti_a_famiglia", { p_codice: codice }))}>Entra</button>
      </fieldset>
      {msg && <p className="avviso grave" role="alert">{msg}</p>}
    </>
  );
}

/** Gestisce accesso e famiglia; quando pronti mostra l'app con l'archivio condiviso. */
export default function Cloud({ children }: { children: (archivio: Archivio, testa: React.ReactNode, nomeUtente: string) => React.ReactNode }) {
  const [sessione, setSessione] = useState<Session | null | undefined>(undefined);
  const [famiglie, setFamiglie] = useState<Famiglia[] | null>(null);
  const [scelta, setScelta] = useState<Famiglia | null>(null);
  const [copiato, setCopiato] = useState(false);
  const [nomeUtente, setNomeUtente] = useState<string | null | undefined>(undefined);
  const [cambiaNome, setCambiaNome] = useState(false);
  const [rinominaFam, setRinominaFam] = useState(false);
  const [persone, setPersone] = useState<Membro[]>([]);

  const idUtente = sessione?.user.id;
  useEffect(() => {
    if (!supabase || !idUtente) { setNomeUtente(undefined); return; }
    supabase.from("profili").select("nome").maybeSingle().then(({ data }) => setNomeUtente(data?.nome ?? null));
  }, [idUtente]);

  const idFamiglia = scelta?.id;
  useEffect(() => {
    if (!supabase || !idFamiglia || !nomeUtente) { setPersone([]); return; }
    supabase.rpc("elenco_membri", { p_famiglia: idFamiglia }).then(({ data }) => setPersone((data as Membro[]) ?? []));
  }, [idFamiglia, nomeUtente]);

  async function salvaNome(nome: string): Promise<string | null> {
    if (!supabase || !idUtente) return "Accesso non disponibile.";
    const { error } = await supabase.from("profili").upsert({ utente_id: idUtente, nome, aggiornato_il: new Date().toISOString() });
    if (error) return messaggio(error);
    setNomeUtente(nome); setCambiaNome(false);
    return null;
  }
  async function salvaNomeFamiglia(nome: string): Promise<string | null> {
    if (!supabase || !scelta) return "Famiglia non disponibile.";
    const { error } = await supabase.from("famiglie").update({ nome }).eq("id", scelta.id);
    if (error) return messaggio(error);
    await caricaFamiglie(); setRinominaFam(false);
    return null;
  }

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => setSessione(data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSessione(s));
    return () => data.subscription.unsubscribe();
  }, []);

  const archivio = useMemo(() => (scelta && supabase ? archivioOnline(supabase, scelta.id) : null), [scelta?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function caricaFamiglie() {
    if (!supabase) return;
    const { data } = await supabase.from("membri_famiglia").select("ruolo, famiglie(id,nome,codice_invito)");
    const elenco: Famiglia[] = (data ?? []).flatMap((r: any) => r.famiglie ? [{ ...r.famiglie, ruolo: r.ruolo }] : []);
    setFamiglie(elenco);
    setScelta((cur) => (cur && elenco.find((f) => f.id === cur.id)) || (elenco.length === 1 ? elenco[0] : null));
  }
  useEffect(() => { if (sessione) caricaFamiglie(); else { setFamiglie(null); setScelta(null); } }, [sessione]);

  const Guscio = ({ children: c }: { children: React.ReactNode }) => (
    <main><h1>{NOME_APP}</h1><p>Piano alimentare per te e per la tua famiglia.</p>{c}</main>
  );
  if (sessione === undefined) return <Guscio><p>Un attimo…</p></Guscio>;
  if (!sessione) return <Guscio><Accesso /></Guscio>;
  if (!famiglie || nomeUtente === undefined) return <Guscio><p>Carico la tua famiglia…</p></Guscio>;
  if (nomeUtente === null) return (
    <Guscio><fieldset><legend>Come ti chiami?</legend>
      <p className="macro">Gli altri della tua famiglia vedranno questo nome, non la tua email. Potrai cambiarlo quando vuoi.</p>
      <ChiediNome etichetta="Il tuo nome" iniziale="" invia={salvaNome} bottone="Continua" />
    </fieldset></Guscio>
  );
  if (!scelta) return <Guscio><ScegliFamiglia elenco={famiglie} scegli={setScelta} ricarica={caricaFamiglie} /></Guscio>;

  const testa = (
    <div className="scheda">
      {rinominaFam
        ? <ChiediNome etichetta="Nome della famiglia" iniziale={scelta.nome} invia={salvaNomeFamiglia} annulla={() => setRinominaFam(false)} />
        : <b>{scelta.nome} {scelta.ruolo === "admin" && <button type="button" className="sec pic" onClick={() => setRinominaFam(true)}>Cambia nome</button>}</b>}
      <div className="macro">Codice di invito: <b>{scelta.codice_invito}</b>{" "}
        <button type="button" className="sec pic" onClick={async () => { try { await navigator.clipboard.writeText(scelta.codice_invito); setCopiato(true); } catch {} }}>{copiato ? "Copiato" : "Copia"}</button>
      </div>
      {persone.length > 0 && (
        <div className="macro">Persone con accesso: {persone.map((p) => `${p.nome ?? "(non ha ancora scelto un nome)"}${p.sono_io ? " (tu)" : ""}`).join(", ")}</div>
      )}
      {cambiaNome
        ? <ChiediNome etichetta="Il tuo nome" iniziale={nomeUtente} invia={salvaNome} annulla={() => setCambiaNome(false)} />
        : <div className="macro">Accesso come <b>{nomeUtente}</b></div>}
      <div className="riga" style={{ marginTop: 8 }}>
        {!cambiaNome && <button type="button" className="sec pic" onClick={() => setCambiaNome(true)}>Cambia il mio nome</button>}
        {famiglie.length > 1 && <button type="button" className="sec pic" onClick={() => setScelta(null)}>Cambia famiglia</button>}
        <button type="button" className="sec pic" onClick={() => supabase!.auth.signOut()}>Esci</button>
      </div>
    </div>
  );
  // La chiave obbliga a ripartire da zero cambiando famiglia: i dati di una non finiscono nell'altra.
  return <div key={scelta.id}>{children(archivio!, testa, nomeUtente)}</div>;
}
