import { NOMI_PRIORITA, PRIORITA, èPriorita, type Priorita } from "@/lib/priorita";

/** Da dove l'app prende i pasti: i dati dell'utente, i database del web o l'IA. Vale per tutta la famiglia. */
export default function PrioritaFonti({ valore, cambia }: { valore: string; cambia: (p: Priorita) => void }) {
  const p: Priorita = èPriorita(valore) ? valore : "ia";
  return (
    <fieldset><legend>Da dove prendere i pasti</legend>
      <p className="macro">Scegli cosa ha la precedenza quando l&apos;app prepara un piano. Le altre fonti entrano solo se servono a completare pasti vari e completi.</p>
      <div className="schede" role="group" aria-label="Priorità delle fonti">
        {PRIORITA.map((x) => (
          <button key={x} type="button" className={p === x ? "on" : ""} aria-pressed={p === x} onClick={() => cambia(x)}>{NOMI_PRIORITA[x].nome}</button>
        ))}
      </div>
      <p className="macro" role="status"><b>Ordine: {NOMI_PRIORITA[p].ordine}.</b> {NOMI_PRIORITA[p].spiega}</p>
      <p className="macro">I pasti sono sempre composti dall&apos;IA con la tua chiave (porzioni, calorie, controlli): la priorità decide con quali dati lavora. I pasti fissi entrano comunque nei giorni che hai scelto.</p>
    </fieldset>
  );
}
