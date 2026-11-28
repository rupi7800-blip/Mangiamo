"use client";
import { NOME_APP } from "@/lib/config";
import { useEffect, useMemo, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";
import { archivioOnline, type Archivio } from "@/lib/archivio";

type Famiglia = { id: string; nome: string; codice_invito: string; ruolo: string };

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
export default function Cloud({ children }: { children: (archivio: Archivio, testa: React.ReactNode) => React.ReactNode }) {
  const [sessione, setSessione] = useState<Session | null | undefined>(undefined);
  const [famiglie, setFamiglie] = useState<Famiglia[] | null>(null);
  const [scelta, setScelta] = useState<Famiglia | null>(null);
  const [copiato, setCopiato] = useState(false);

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
  if (!famiglie) return <Guscio><p>Carico la tua famiglia…</p></Guscio>;
  if (!scelta) return <Guscio><ScegliFamiglia elenco={famiglie} scegli={setScelta} ricarica={caricaFamiglie} /></Guscio>;

  const testa = (
    <div className="scheda">
      <b>{scelta.nome}</b>
      <div className="macro">Codice di invito: <b>{scelta.codice_invito}</b>{" "}
        <button type="button" className="sec pic" onClick={async () => { try { await navigator.clipboard.writeText(scelta.codice_invito); setCopiato(true); } catch {} }}>{copiato ? "Copiato" : "Copia"}</button>
      </div>
      <div className="macro">{sessione.user.email}</div>
      <div className="riga" style={{ marginTop: 8 }}>
        {famiglie.length > 1 && <button type="button" className="sec pic" onClick={() => setScelta(null)}>Cambia famiglia</button>}
        <button type="button" className="sec pic" onClick={() => supabase!.auth.signOut()}>Esci</button>
      </div>
    </div>
  );
  // La chiave obbliga a ripartire da zero cambiando famiglia: i dati di una non finiscono nell'altra.
  return <div key={scelta.id}>{children(archivio!, testa)}</div>;
}
