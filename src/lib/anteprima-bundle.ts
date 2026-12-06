/**
 * Punto d'ingresso per l'anteprima (docs/index.html): raccoglie, senza altre dipendenze, il codice dell'app
 * che l'anteprima riusa tale e quale: esportazione dei file e modifica dei pasti.
 */
import { costruisciDocumento, genera, nomeFile, ETICHETTA_FORMATO, FORMATI, AMBITI, MIME } from "./esporta/index";
import { aggiungiPasto, daPasto, kcalDaMacro, LIMITI, pastoVuoto, tipoProposto, togliPastoDelUtente, validaPasto } from "./pasto-utente";
import { descriviCosto, formattaEuro } from "./spesa";
import { frequenzeRispettate, rispettaFrequenze, pastoHa, giorniAttesi } from "./frequenze";
import { alimentiRipetuti, pastiRipetuti, firmaNome, usoIngredientiPrincipali } from "./qualita";
import * as varieta from "./varieta";
import { leggiProtetto, scriviProtetto } from "./memoria";
import * as stagione from "./stagione";
import * as alimenti from "./alimenti";
import * as pianiEsempio from "./piani-esempio";
import * as prodotti from "./prodotti";
import * as speseReali from "./spese-reali";
import * as priorita from "./priorita";
import * as backup from "./backup-cifrato";
import * as cartellaBackup from "./cartella-backup";
import { MIN_PASSPHRASE } from "./cifratura";
import { leggiFile, ErroreFile } from "./lettura-file";
import * as ricerca from "./ricerca";
import * as daEvitare from "./da-evitare";
import { applicaPastiFissi, nomiGiorni, perTipo, pulisciPastiFissi } from "./pasti-fissi";
import { generaPianoInterno, sostituisciPastoInterno } from "./motore/motore";
import { CIBI } from "./motore/cibi";
import { evitaPiattiRipetuti, separaRipetizioni } from "./ripetizioni";

(globalThis as unknown as { Mangiamo: unknown }).Mangiamo = {
  daEvitare,
  ricerca,
  varieta: { ...varieta, firmaNome, usoIngredientiPrincipali },
  pastiFissi: { applicaPastiFissi, nomiGiorni, perTipo, pulisciPastiFissi },
  esporta: { costruisciDocumento, genera, nomeFile, ETICHETTA_FORMATO, FORMATI, AMBITI, MIME },
  pasto: { aggiungiPasto, daPasto, kcalDaMacro, LIMITI, pastoVuoto, tipoProposto, togliPastoDelUtente, validaPasto },
  spesa: { descriviCosto, formattaEuro },
  frequenze: { frequenzeRispettate, rispettaFrequenze, pastoHa, giorniAttesi },
  memoria: { leggiProtetto, scriviProtetto },
  stagione, alimenti, pianiEsempio, prodotti, speseReali, priorita, backup, cartellaBackup, MIN_PASSPHRASE, lettura: { leggiFile, ErroreFile },
  motore: { generaPianoInterno, sostituisciPastoInterno, categorie: Object.fromEntries(CIBI.map((c) => [c.nome, c.cat])) },
  ripetizioni: { alimentiRipetuti, pastiRipetuti, separaRipetizioni, evitaPiattiRipetuti },
};
