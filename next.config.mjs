// Intestazioni di sicurezza su ogni risposta. La chiave IA e i dati di salute passano solo da qui: niente incorniciamento,
// niente script o collegamenti verso siti non previsti, niente invio dell'indirizzo della pagina ad altri siti.
const supabase = (() => { try { return process.env.NEXT_PUBLIC_SUPABASE_URL ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL) : null; } catch { return null; } })();
const sviluppo = process.env.NODE_ENV !== "production";

const csp = [
  "default-src 'self'",
  // Next inserisce piccoli script in linea; in sviluppo serve anche eval.
  `script-src 'self' 'unsafe-inline'${sviluppo ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  // Il browser parla solo con questo sito e con il progetto Supabase configurato (se c'è).
  `connect-src 'self'${supabase ? ` ${supabase.origin} wss://${supabase.host}` : ""}${sviluppo ? " ws:" : ""}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...(sviluppo ? [] : ["upgrade-insecure-requests"]),
].join("; ");

const intestazioni = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "no-referrer" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
];

export default {
  poweredByHeader: false,
  async headers() {
    return [
      { source: "/:path*", headers: intestazioni },
      // Le risposte delle API non si conservano in nessuna cache.
      { source: "/api/:path*", headers: [{ key: "Cache-Control", value: "no-store" }] },
    ];
  },
};
