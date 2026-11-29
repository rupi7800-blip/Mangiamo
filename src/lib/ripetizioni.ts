import type { Piano } from "./schema";
import { frequenzeRispettate, scalaAlleCalorie, type Frequenza, type OpzioniFrequenze } from "./frequenze";
import { alimentiDelPasto, alimentiInComune, alimentiRipetuti, proteineInComune } from "./qualita";

type Pasto = Piano["giorni"][0]["pasti"][0];

const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
/** Il pasto meno importante cede il posto per primo: merenda, spuntino, colazione, poi cena e pranzo. */
const importanza = (tipo: string) => ["merenda", "spuntino", "colazione", "cena", "pranzo"].indexOf(tipo);

/**
 * Regola «mai due alimenti uguali nello stesso giorno, nel limite del possibile»: se carne, pesce, uova o legumi compaiono in due pasti
 * dello stesso giorno, uno dei due piatti è sostituito da un piatto intero (di un altro giorno o dell'archivio) che non ripete nulla.
 * Non tocca i pasti scritti dall'utente, non altera mai un piatto, e annulla ogni cambio che rompa le frequenze obbligatorie.
 */
export function separaRipetizioni(piano: Piano, frequenze: Frequenza[] = [], giorni = 7, opz: OpzioniFrequenze = {}): { piano: Piano; modificato: boolean } {
  const p = clone(piano);
  let modificato = false;
  const obbligoPrima = frequenze.length === 0 || frequenzeRispettate(piano, frequenze, giorni);
  const regge = () => frequenze.length === 0 || !obbligoPrima || frequenzeRispettate(p, frequenze, giorni);
  const usati = new Map<string, number>();
  for (const g of p.giorni) for (const m of g.pasti) usati.set(m.nome, (usati.get(m.nome) ?? 0) + 1);
  for (let d = 0; d < p.giorni.length; d++) {
    for (let giro = 0; giro < 4; giro++) {
      const rip = alimentiRipetuti(p.giorni[d]).filter((x) => x.proteico);
      if (!rip.length) break;
      const indici = p.giorni[d].pasti.flatMap((m, i) => (!m.manuale && rip.some((x) => alimentiDelPasto(m).has(x.alimento)) ? [i] : []))
        .sort((a, b) => importanza(p.giorni[d].pasti[a].tipo) - importanza(p.giorni[d].pasti[b].tipo));
      let fatto = false;
      for (const i of indici) {
        const m = p.giorni[d].pasti[i];
        const altri = p.giorni[d].pasti.filter((_, j) => j !== i);
        const visti = new Set<string>();
        const pool: Pasto[] = [...p.giorni.flatMap((g, dd) => (dd === d ? [] : g.pasti.filter((x) => x.tipo === m.tipo && !x.manuale))), ...(opz.candidati ? opz.candidati(m.tipo, "", []) : [])]
          .filter((c) => !visti.has(c.nome) && visti.add(c.nome) && proteineInComune(c, altri) === 0)
          .sort((a, b) => alimentiInComune(a, altri) - alimentiInComune(b, altri) || (usati.get(a.nome) ?? 0) - (usati.get(b.nome) ?? 0));
        for (const c of pool) {
          p.giorni[d].pasti[i] = scalaAlleCalorie(c, m.kcal);
          if (regge()) { usati.set(c.nome, (usati.get(c.nome) ?? 0) + 1); fatto = true; modificato = true; break; }
          p.giorni[d].pasti[i] = m;
        }
        if (fatto) break;
      }
      if (!fatto) break; // nel limite del possibile: se non c'è un piatto adatto, resta com'è
    }
  }
  return { piano: modificato ? p : piano, modificato };
}
