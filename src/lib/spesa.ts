import type { Piano } from "./schema";

export type VoceSpesa = { nome: string; grammi: number; giaDisponibile: boolean };

/** Somma gli ingredienti di tutto il piano. Funzione pura. */
export function listaSpesa(piano: Piano, disponibili: string[] = []): VoceSpesa[] {
  const posseduti = disponibili.map((d) => d.trim().toLowerCase()).filter(Boolean);
  const totali = new Map<string, number>();
  for (const g of piano.giorni)
    for (const p of g.pasti)
      for (const i of p.ingredienti) {
        const k = i.nome.trim().toLowerCase();
        totali.set(k, (totali.get(k) ?? 0) + i.grammi);
      }
  return [...totali]
    .map(([nome, grammi]) => ({
      nome, grammi: Math.round(grammi),
      giaDisponibile: posseduti.some((d) => nome.includes(d) || d.includes(nome)),
    }))
    .sort((a, b) => Number(a.giaDisponibile) - Number(b.giaDisponibile) || a.nome.localeCompare(b.nome, "it"));
}

/** Sostituisce un pasto senza modificare il piano originale. */
export function sostituisciPastoNelPiano(piano: Piano, giorno: number, pasto: number, nuovo: Piano["giorni"][0]["pasti"][0]): Piano {
  if (!piano.giorni[giorno]?.pasti[pasto]) throw new RangeError("Pasto inesistente");
  return {
    giorni: piano.giorni.map((g, gi) =>
      gi !== giorno ? g : { ...g, pasti: g.pasti.map((p, pi) => (pi === pasto ? nuovo : p)) }),
  };
}
