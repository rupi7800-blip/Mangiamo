import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

/**
 * Guardia: nessun segreto deve mai finire nel repository. Se questo test fallisce, NON committare: togli il segreto
 * dal file, mettilo solo nelle variabili d'ambiente del servizio che ospita l'app e, se era già stato pubblicato, cambia la chiave.
 */
const RADICE = process.cwd();
const SALTA = new Set(["node_modules", ".git", ".next", "coverage"]);

function tutti(dir: string, out: string[] = []): string[] {
  for (const nome of readdirSync(dir)) {
    if (SALTA.has(nome)) continue;
    const p = join(dir, nome);
    const s = statSync(p);
    if (s.isDirectory()) tutti(p, out); else if (s.size < 3_000_000) out.push(p);
  }
  return out;
}

const MODELLI: [string, RegExp][] = [
  ["chiave Anthropic", /sk-ant-[A-Za-z0-9_-]{20,}/],
  ["token JWT (chiavi Supabase)", /eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}/],
  ["chiave segreta Supabase", /sb_secret_[A-Za-z0-9_-]{10,}/],
  ["token GitHub", /\b(?:ghp|gho|ghs|ghu)_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}/],
  ["chiave privata", /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ["indirizzo con nome e password", /https?:\/\/[^/\s:@'"]+:[^/\s@'"]+@/],
];

/** I file versionati (quelli che finiscono nel repository); se git non c'è, tutti i file del disco. */
function versionati(): string[] {
  try {
    const nomi = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], { cwd: RADICE, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).split("\0").filter(Boolean);
    return nomi.map((n) => join(RADICE, n)).filter((p) => { try { return statSync(p).size < 3_000_000; } catch { return false; } });
  } catch { return tutti(RADICE); }
}

describe("nessun segreto nel repository", () => {
  const file = versionati().filter((p) => !/\.(png|jpg|jpeg|gif|ico|woff2?|pdf|xlsx|docx)$/i.test(p));

  it("nessun file contiene chiavi, token o password", () => {
    expect(file.length).toBeGreaterThan(20);
    const trovati: string[] = [];
    for (const p of file) {
      const testo = readFileSync(p, "utf8");
      for (const [nome, re] of MODELLI) if (re.test(testo)) trovati.push(`${relative(RADICE, p)}: ${nome}`);
    }
    expect(trovati).toEqual([]);
  });

  it("nessun file .env con valori reali: c'è solo .env.example, con i valori vuoti", () => {
    const env = file.map((p) => relative(RADICE, p)).filter((p) => /(^|\/)\.env(\..*)?$/.test(p) && p !== ".env.example");
    expect(env).toEqual([]);
    const esempio = readFileSync(join(RADICE, ".env.example"), "utf8");
    for (const riga of esempio.split("\n")) {
      const m = riga.match(/^([A-Z0-9_]*(?:KEY|SECRET|TOKEN|PASSWORD)[A-Z0-9_]*)=(.*)$/);
      if (m) expect(m[2].trim(), `${m[1]} in .env.example deve restare vuoto`).toBe("");
    }
  });

  it("nessuna chiave in variabili NEXT_PUBLIC (finirebbero nel browser di tutti)", () => {
    const esempio = readFileSync(join(RADICE, ".env.example"), "utf8");
    expect(esempio).not.toMatch(/NEXT_PUBLIC_[A-Z0-9_]*(SECRET|SERVICE|ANTHROPIC|PRIVATE)/);
    for (const p of file.filter((x) => /\.(ts|tsx|mjs|js)$/.test(x) && /[\\/]src[\\/]/.test(x) && !/\.test\./.test(x))) {
      expect(readFileSync(p, "utf8"), relative(RADICE, p)).not.toMatch(/NEXT_PUBLIC_[A-Z0-9_]*(SECRET|SERVICE|ANTHROPIC|PRIVATE)/);
    }
  });

  it("il codice non registra mai chiavi né richieste nei log", () => {
    for (const p of file.filter((x) => /[\\/]src[\\/]/.test(x) && /\.(ts|tsx)$/.test(x) && !/\.test\./.test(x))) {
      const t = readFileSync(p, "utf8");
      expect(t, `${relative(RADICE, p)}: niente console.log di intestazioni o chiavi`).not.toMatch(/console\.(log|info|debug|error|warn)\([^)]*(chiave|x-chiave-ia|headers|apiKey)/i);
    }
  });
});
