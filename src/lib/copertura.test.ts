import { describe, expect, it } from "vitest";
import { coperturaAlimenti } from "./copertura";
const pasto = (...n: string[]) => ({ ingredienti: n.map((nome) => ({ nome })) });
describe("coperturaAlimenti", () => {
  it("riconosce singolare e plurale e segnala i non usati", () => {
    const piano = { giorni: [{ pasti: [pasto("porro", "riso"), pasto("radicchio rosso")] }, { pasti: [pasto("spinaci"), pasto("pollo")] }] };
    const c = coperturaAlimenti(piano, ["porri", "radicchio", "cavolo nero", "broccoli"]);
    expect(c.nonUsati).toEqual(["cavolo nero", "broccoli"]);
    expect(c.usati).toBe(2);
    expect(c.richiesti).toBe(2);
  });
  it("lista vuota: niente da chiedere", () => expect(coperturaAlimenti({ giorni: [{ pasti: [pasto("riso")] }] }, []).richiesti).toBe(0));
});
