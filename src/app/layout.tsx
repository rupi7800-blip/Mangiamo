import "./globals.css";
import { NOME_APP } from "@/lib/config";
export const metadata = { title: NOME_APP, description: "Piano alimentare con intelligenza artificiale" };
export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="it"><body>{children}</body></html>;
}
