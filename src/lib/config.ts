/** Nome dell'app mostrato a schermo: si sceglie con NEXT_PUBLIC_NOME_APP (predefinito: Mangiamo). */
export const NOME_APP = (process.env.NEXT_PUBLIC_NOME_APP ?? "").trim().slice(0, 40) || "Mangiamo";
