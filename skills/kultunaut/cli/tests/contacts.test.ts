import { expect, test } from "bun:test";
import { withoutContacts as w } from "../src/lib/contacts";

// planted values only
test("e-mail addresses and phone numbers are removed", () => {
  expect(w("Skriv til a.b@example.dk.")).toBe("Skriv til [e-mail].");
  for (const n of ["12345678", "12 34 56 78", "12.34.56.78", "12-34-56-78", "1234 5678", "+45 12 34 56 78", "+4512345678", "0045 12345678", "12 345 678"]) {
    expect(w(`Ring på ${n}.`)).toBe("Ring på [telefon].");
    expect(w(`sms til Planted (${n}), tak`)).toBe("sms til Planted ([telefon]), tak");
  }
});
test("dates, times, years, prices and addresses of pages stay", () => {
  for (const t of ["05.12.2026", "kl. 10.30 12.30", "10.30-12.30", "2025 2026", "2025-2026", "1000-1600", "2026-12-05", "1.250 kr", "2400 Kbh NV", "https://example.dk/12345678", "ArrNr=20497565", "10, 12, 14 og 16", "12 34 56"]) expect(w(t)).toBe(t);
});
