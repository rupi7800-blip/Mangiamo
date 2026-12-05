import { beforeEach, describe, expect, it, vi } from "vitest";

const crea = vi.hoisted(() => vi.fn());
vi.mock("@anthropic-ai/sdk", () => ({
  default: class { static AuthenticationError = class extends Error {}; messages = { create: crea }; },
}));

import { azzeraLimiti, leggiRichiesta, MAX_CORPO_BYTES } from "./protezione";
import { risolviChiave, ChiaveMancante } from "./ia";
import { POST } from "@/app/api/piano/route";

const richiesta = (init: { headers?: Record<string, string>; body?: string; url?: string } = {}) =>
  new Request(init.url ?? "http://app.test/api/piano", { method: "POST", headers: { "content-type": "application/json", host: "app.test", ...init.headers }, body: init.body ?? "{}" });

beforeEach(() => { azzeraLimiti(); crea.mockReset(); });

describe("protezione delle API", () => {
  it("accetta una richiesta normale della stessa origine", async () => {
    const r = await leggiRichiesta(richiesta({ headers: { origin: "http://app.test", "sec-fetch-site": "same-origin", "x-chiave-ia": "sk-x" }, body: '{"a":1}' }));
    expect(r).toEqual({ corpo: { a: 1 } });
  });
  it("blocca un altro sito (Origin diversa) e le richieste cross-site", async () => {
    const a = await leggiRichiesta(richiesta({ headers: { origin: "https://sito-cattivo.example", "x-chiave-ia": "sk-x" } }));
    expect("risposta" in a && a.risposta.status).toBe(403);
    const b = await leggiRichiesta(richiesta({ headers: { "sec-fetch-site": "cross-site", "x-chiave-ia": "sk-x" } }));
    expect("risposta" in b && b.risposta.status).toBe(403);
  });
  it("rifiuta contenuti che non sono JSON (text/plain è la via dei form cross-site)", async () => {
    const r = await leggiRichiesta(richiesta({ headers: { "content-type": "text/plain", "x-chiave-ia": "sk-x" } }));
    expect("risposta" in r && r.risposta.status).toBe(415);
  });
  it("rifiuta corpi troppo grandi, prima di elaborarli", async () => {
    const r = await leggiRichiesta(richiesta({ headers: { "x-chiave-ia": "sk-x" }, body: JSON.stringify({ x: "a".repeat(MAX_CORPO_BYTES) }) }));
    expect("risposta" in r && r.risposta.status).toBe(413);
    const dichiarato = await leggiRichiesta(richiesta({ headers: { "x-chiave-ia": "sk-x", "content-length": String(MAX_CORPO_BYTES + 1) } }));
    expect("risposta" in dichiarato && dichiarato.risposta.status).toBe(413);
  });
  it("limita la frequenza per indirizzo: dopo 30 richieste al minuto risponde 429 con Retry-After", async () => {
    let ultimo = 200;
    for (let i = 0; i < 31; i++) {
      const r = await leggiRichiesta(richiesta({ headers: { "x-chiave-ia": "sk-x", "x-forwarded-for": "203.0.113.9" } }));
      if ("risposta" in r) { ultimo = r.risposta.status; expect(r.risposta.headers.get("retry-after")).toBe("60"); break; }
    }
    expect(ultimo).toBe(429);
    const altro = await leggiRichiesta(richiesta({ headers: { "x-chiave-ia": "sk-x", "x-forwarded-for": "203.0.113.10" } }));
    expect("corpo" in altro).toBe(true);                                    // un altro indirizzo non è toccato
  });
  it("senza chiave dell'utente (si userebbe quella del server) il limite è molto più stretto", async () => {
    const esiti: number[] = [];
    for (let i = 0; i < 7; i++) { const r = await leggiRichiesta(richiesta({ headers: { "x-forwarded-for": "198.51.100.7" } })); esiti.push("risposta" in r ? r.risposta.status : 200); }
    expect(esiti.filter((x) => x === 429).length).toBeGreaterThanOrEqual(2);
  });
  it("l'indirizzo si prende dal proxy (ultimo valore), non dal primo che sceglie chi chiama: inventarne non aggira il limite", async () => {
    let bloccate = 0;
    for (let i = 0; i < 35; i++) {
      const r = await leggiRichiesta(richiesta({ headers: { "x-chiave-ia": "sk-x", "x-forwarded-for": `10.0.0.${i}, 203.0.113.50` } }));
      if ("risposta" in r && r.risposta.status === 429) bloccate++;
    }
    expect(bloccate).toBeGreaterThanOrEqual(4);
  });
  it("il corpo si interrompe appena supera il limite, anche senza content-length (invio a pezzi)", async () => {
    const pezzo = new TextEncoder().encode("a".repeat(100_000));
    let inviati = 0;
    const flusso = new ReadableStream<Uint8Array>({ pull(c) { if (inviati++ < 20) c.enqueue(pezzo); else c.close(); } });
    const req = new Request("http://app.test/api/piano", { method: "POST", headers: { "content-type": "application/json", host: "app.test", "x-chiave-ia": "sk-x" }, body: flusso, duplex: "half" } as RequestInit);
    const r = await leggiRichiesta(req);
    expect("risposta" in r && r.risposta.status).toBe(413);
    expect(inviati).toBeLessThan(10);                                       // non ha letto tutto
  });
  it("con la chiave del server c'è un tetto orario per tutti, anche cambiando indirizzo", async () => {
    let bloccate = 0;
    for (let i = 0; i < 80; i++) {
      const r = await leggiRichiesta(richiesta({ headers: { "x-real-ip": `198.51.100.${i}` } }));
      if ("risposta" in r && r.risposta.status === 429) bloccate++;
    }
    expect(bloccate).toBeGreaterThanOrEqual(15);                            // 60 all'ora in tutto
  });
  it("le API non rivelano i dettagli della validazione", async () => {
    const res = await POST(richiesta({ headers: { "x-chiave-ia": "sk-x" }, body: '{"profilo":1}' }));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ errore: "Dati non validi" });
    expect(crea).not.toHaveBeenCalled();
  });
  it("una richiesta cross-site non arriva mai all'IA", async () => {
    const res = await POST(richiesta({ headers: { origin: "https://sito-cattivo.example", "x-chiave-ia": "sk-x" } }));
    expect(res.status).toBe(403);
    expect(crea).not.toHaveBeenCalled();
  });
});

describe("chiave di riserva del server", () => {
  it("non si usa se non è abilitata di proposito, anche se la variabile esiste", () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "sk-ant-del-server");
    vi.stubEnv("USA_CHIAVE_SERVER", "");
    expect(() => risolviChiave("")).toThrow(ChiaveMancante);
    vi.stubEnv("USA_CHIAVE_SERVER", "true");
    expect(risolviChiave("")).toBe("sk-ant-del-server");
    expect(risolviChiave("sk-utente")).toBe("sk-utente");                  // quella dell'utente prevale sempre
    vi.unstubAllEnvs();
  });
});
