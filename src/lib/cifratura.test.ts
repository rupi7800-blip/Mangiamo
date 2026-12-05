import { describe, expect, it } from "vitest";
import { cifra, cifraJson, decifra, decifraJson, derivaChiave, èCifrato, nuovaChiaveLocale, ErroreCifratura, cifraturaDisponibile } from "./cifratura";

// Poche iterazioni nei test: la derivazione vera usa 600.000.
const veloce = (p: string, s: string) => derivaChiave(p, s, 1000);

describe("cifratura", () => {
  it("è disponibile e il testo cifrato non contiene il testo in chiaro", async () => {
    expect(cifraturaDisponibile()).toBe(true);
    const k = await nuovaChiaveLocale();
    const c = await cifra("sk-ant-api03-SEGRETISSIMA", k);
    expect(èCifrato(c)).toBe(true);
    expect(c).not.toContain("SEGRETISSIMA");
    expect(await decifra(c, k)).toBe("sk-ant-api03-SEGRETISSIMA");
  });
  it("ogni cifratura è diversa (IV casuale) ma si decifra sempre", async () => {
    const k = await nuovaChiaveLocale();
    const a = await cifra("uguale", k), b = await cifra("uguale", k);
    expect(a).not.toBe(b);
    expect(await decifra(a, k)).toBe(await decifra(b, k));
  });
  it("le chiavi non sono esportabili", async () => {
    const k = await nuovaChiaveLocale();
    expect(k.extractable).toBe(false);
    await expect(crypto.subtle.exportKey("raw", k)).rejects.toThrow();
    expect((await veloce("passphrase lunga", "fam")).extractable).toBe(false);
  });
  it("una chiave diversa, un contesto diverso o un dato alterato non si decifrano", async () => {
    const k = await nuovaChiaveLocale(), altra = await nuovaChiaveLocale();
    const c = await cifra("dato", k, "persona-1");
    await expect(decifra(c, altra, "persona-1")).rejects.toBeInstanceOf(ErroreCifratura);
    await expect(decifra(c, k, "persona-2")).rejects.toBeInstanceOf(ErroreCifratura);   // un dato non si può spostare in un'altra riga
    const alterato = c.slice(0, -3) + (c.endsWith("AAA") ? "BBB" : "AAA");
    await expect(decifra(alterato, k, "persona-1")).rejects.toBeInstanceOf(ErroreCifratura);
    await expect(decifra("testo in chiaro", k)).rejects.toBeInstanceOf(ErroreCifratura);
  });
  it("la stessa passphrase e la stessa famiglia danno la stessa chiave; passphrase o famiglia diverse no", async () => {
    const a = await veloce("la nostra passphrase", "fam-1"), a2 = await veloce("la nostra passphrase", "fam-1");
    const b = await veloce("un'altra passphrase", "fam-1"), c = await veloce("la nostra passphrase", "fam-2");
    const t = await cifra("dato", a, "x");
    expect(await decifra(t, a2, "x")).toBe("dato");
    await expect(decifra(t, b, "x")).rejects.toBeInstanceOf(ErroreCifratura);
    await expect(decifra(t, c, "x")).rejects.toBeInstanceOf(ErroreCifratura);
  });
  it("cifra e decifra oggetti, anche grandi e con accenti", async () => {
    const k = await nuovaChiaveLocale();
    const grande = { nome: "Giuseppe è già à casa", dati: Array.from({ length: 5000 }, (_, i) => ({ i, t: "pesce e verdure ù" })) };
    const t = await cifraJson(grande, k, "ctx");
    expect(t).not.toContain("Giuseppe");
    expect(await decifraJson(t, k, "ctx")).toEqual(grande);
  });
});
