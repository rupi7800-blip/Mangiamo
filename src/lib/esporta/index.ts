import type { Documento, Formato } from "./modello";
import { MIME } from "./modello";
import { comeTesto } from "./testo";
import { comeXlsx } from "./xlsx";
import { comeDocx } from "./docx";
import { comePdf } from "./pdf";

export * from "./modello";
export * from "./documenti";
export { comeTesto, comeXlsx, comeDocx, comePdf };

/** Genera il file nel formato scelto. */
export function genera(doc: Documento, formato: Formato): Uint8Array {
  if (formato === "xlsx") return comeXlsx(doc);
  if (formato === "docx") return comeDocx(doc);
  if (formato === "pdf") return comePdf(doc);
  return new TextEncoder().encode(comeTesto(doc));
}

/** Salva il file sul dispositivo (scaricamento del browser). */
export function scarica(nome: string, formato: Formato, dati: Uint8Array): void {
  const blob = new Blob([dati as BlobPart], { type: MIME[formato] });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = nome; a.rel = "noopener";
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
