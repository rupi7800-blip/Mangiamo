import "./globals.css";
export const metadata = { title: "Mangiamo", description: "Piano alimentare con intelligenza artificiale" };
export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="it"><body>{children}</body></html>;
}
