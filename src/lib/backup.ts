import { leggiFamiglia, type Membro } from "./famiglia";
import { ErroreBackup, apriFileCifrato, creaFileCifrato, èOggetto } from "./backup-cifrato";
export * from "./backup-cifrato";

/**
 * Copia di sicurezza di tutti i dati dell'app. Il contenuto ha lo STESSO formato con cui l'app li conserva
 * (persone con profilo, piani, prodotti, pasti fissi…): si può rimettere com'è. Poiché contiene dati di salute,
 * il file è sempre cifrato con una frase scelta dall'utente (AES-256-GCM). La chiave IA NON ne fa parte.
 */
export type ContenutoBackup = {
  /** Come in «mangiamo-famiglia»: { membri, attivo }. */
  famiglia: { membri: Membro[]; attivo: string };
  /** Scelta dei modelli e registro dei consumi, come sul dispositivo. */
  modelli: Record<string, unknown>;
  consumi: Record<string, unknown>;
};
/** Il testo del file di backup dell'app (JSON), cifrato con la chiave data. */
export const creaFileBackup = (c: ContenutoBackup, chiave: CryptoKey, sale: string, quando = new Date()): Promise<string> =>
  creaFileCifrato({ famiglia: { membri: c.famiglia.membri, attivo: c.famiglia.attivo }, modelli: c.modelli, consumi: c.consumi }, chiave, sale, quando);

/** Decifra e controlla un backup dell'app. Con una frase sbagliata o un file alterato lancia un errore chiaro. */
export async function apriFileBackup(testo: string, chiaveOFrase: CryptoKey | string): Promise<{ contenuto: ContenutoBackup; creato: string }> {
  const { dati: o, creato } = await apriFileCifrato(testo, chiaveOFrase);
  if (!èOggetto(o)) throw new ErroreBackup("Il contenuto del backup è danneggiato.");
  const fam = leggiFamiglia(JSON.stringify(o.famiglia));
  if (!fam) throw new ErroreBackup("Il backup non contiene nessuna persona valida.");
  return { contenuto: { famiglia: fam, modelli: èOggetto(o.modelli) ? o.modelli : {}, consumi: èOggetto(o.consumi) ? o.consumi : {} }, creato };
}

