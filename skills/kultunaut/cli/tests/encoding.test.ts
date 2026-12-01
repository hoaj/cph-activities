import { expect, test } from "bun:test";
import { allRepaired, repaired } from "../src/lib/encoding";

const garbled = (s: string) => new TextDecoder("windows-1252").decode(new TextEncoder().encode(s));

test("UTF-8 read as ISO-8859-1 is read again", () => {
  for (const s of ["Øresundsvej 4-8, København S", "Entré: 50 kr", "Æbler – ’citat’ …", "À la carte", "plain"]) expect(repaired(garbled(s))).toBe(s);
});
test("a character whose last byte became a space does not keep the rest from being read", () => {
  const collapsed = (t: string) => garbled(t).replace(/\s+/g, " ").trim();
  expect(repaired(collapsed("Små 2 à 3 værker"))).toBe("Små 2 à 3 værker");
  expect(repaired(collapsed("Små\u00a0værker"))).toBe("Små værker");
});
test("a text that is right stays", () => {
  for (const s of ["Øresundsvej 4-8, København S", "Entré: 50 kr", "Æbler – ’citat’", "Ærø", "日本", "", "plain", "Ã og Â", "Størrelse Ã¸"]) expect(repaired(s)).toBe(s);
});
test("one right letter anywhere leaves the page as it is", () => {
  for (const t of ["Udstillingen “BLÅ”", "Teater “LE CAFÉ”", "“Kom så…”", "BLÅ’s bar", "“Et voilà…”"]) expect(allRepaired({ title: t, address: "Planted Gade 1, København" })).toEqual({ title: t, address: "Planted Gade 1, København" });
});
test("what is no UTF-8 stays", () => {
  expect(repaired("“Et voilà…”")).toBe("“Et voilà…”");
});
test("every string of a page", () => {
  expect(allRepaired({ a: garbled("København"), b: [garbled("Entré")], c: null, d: 1 })).toEqual({ a: "København", b: ["Entré"], c: null, d: 1 });
});
