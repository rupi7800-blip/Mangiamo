export type VoceRiepilogo = { etichetta: string; n: number; vai: () => void; aiuto: string };

/** Quadro delle liste dell'utente: quante voci ha ognuna e un tasto per aprirla. */
export default function RiepilogoListe({ voci, nome }: { voci: VoceRiepilogo[]; nome: string }) {
  return (
    <fieldset id="riepilogo-liste"><legend>Le mie liste ({nome})</legend>
      <p className="macro">Tutto quello che hai caricato o scritto, in un colpo d&apos;occhio. Tocca una lista per aprirla, cercarci dentro e correggerla.</p>
      <ul style={{ listStyle: "none", padding: 0, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 8 }}>
        {voci.map((v) => (
          <li key={v.etichetta}>
            <button type="button" className="sec" style={{ width: "100%", textAlign: "left" }} onClick={v.vai} aria-label={`${v.etichetta}: ${v.n}. ${v.aiuto}`}>
              <b style={{ fontSize: "1.3em" }}>{v.n}</b> {v.etichetta}
              <span className="macro" style={{ display: "block" }}>{v.n === 0 ? v.aiuto : "Apri la lista"}</span>
            </button>
          </li>
        ))}
      </ul>
    </fieldset>
  );
}
