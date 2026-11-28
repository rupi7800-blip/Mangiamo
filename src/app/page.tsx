"use client";
import App from "@/components/App";
import Cloud from "@/components/Cloud";
import { archivioLocale } from "@/lib/archivio";
import { onlineAttivo } from "@/lib/supabase";

export default function Pagina() {
  // Con Supabase configurato servono accesso e famiglia; altrimenti l'app lavora sul dispositivo.
  if (!onlineAttivo) return <App archivio={archivioLocale} />;
  return <Cloud>{(archivio, testa, nome) => <App key={archivio.condiviso ? "online" : "locale"} archivio={archivio} testa={testa} nomeIniziale={nome} />}</Cloud>;
}
