import { describe, expect, test } from "bun:test";
import * as N from "../../src/collect/normalise";
import { itemsOf } from "../../src/collect/sources";
import { placeInText } from "../../src/collect/sources/visitorservice";
import { teaterbilletterSoldOut } from "../../src/collect/sources/teaterbilletter";

describe("normalise", () => {
  test("parsePrice reads kr. ranges and ignores pointers", () => {
    expect(N.parsePrice("120-250 kr.")).toEqual({ min: 120, max: 250 });
    expect(N.parsePrice("99,50 DKK")).toEqual({ min: 99.5, max: 99.5 });
    expect(N.parsePrice("Se billetsiden")).toEqual({ min: null, max: null });
    expect(N.parsePrice(null)).toEqual({ min: null, max: null });
  });

  test("kulturkbh: the source's own address, and the end that its text gives", () => {
    const [r] = itemsOf("kulturkbh", { events: [{ title: "Gratis entré til Planted Museum", date: "2026-12-02", time: "10:00", venue: "Planted Museum", address: "Planted Plads 2, 1213 København K", description: "Gratis adgang alle onsdage. Kl. 10-17." }] }, "2026-12-02");
    expect(r).toMatchObject({ venue: "Planted Museum", address: "Planted Plads 2, 1213 København K", time: "10:00", endTime: "17:00" });
  });
  test("an end in the text only for the same start", () => {
    const end = (time: string | null, text: string) => N.endInText(time, text);
    expect([end("10:00", "Kl. 10-17."), end("11:00", "Kl. 11-18"), end("09:30", "kl. 9.30–12"), end("19:00", "Kl. 19:00-21:30"), end("10:00", "Kl. 11-17"), end(null, "Kl. 10-17"), end("10:00", "Gratis"), end("10:00", "Kl. 10-2026"), end("10:00", "Dørene åbner kl. 9.30-10. Kl. 10-17"), end("10:00", "Tirsdag-søndag kl. 10-17, onsdag kl. 10-21")]).toEqual(["17:00", "18:00", "12:00", "21:30", null, null, null, null, "17:00", null]);
  });
  test("kulturkbh: free is price 0, the type tells indoor, the id does not depend on the list position", () => {
    const row = { title: "Foredrag", date: "2026-11-21", time: "19:00:00", venue: "Biblioteket, Gade 1", price: null, free: true, type: "foredrag", url: "https://k" };
    const [a] = itemsOf("kulturkbh", { events: [row] }, "2026-11-21");
    const [b] = itemsOf("kulturkbh", { events: [{ ...row, title: "Andet" }, row] }, "2026-11-21").slice(1);
    expect(a!.id).toBe(b!.id);
    expect(a).toMatchObject({ source: "kulturkbh", time: "19:00", venue: "Biblioteket", address: "Biblioteket, Gade 1", priceMin: 0, free: true, indoor: true, url: "https://k" });
  });

  test("billetto: drops ongoing rows, keeps slots and the day's end time", () => {
    const rows = itemsOf("billetto", { events: [
      { id: "1", title: "A", startsAt: "2026-11-21T11:00:00", endsAt: "2026-11-21T13:30:00", price: 50, priceRange: "50-80 kr.", times: ["11:00", "11:30"], onSale: true },
      { id: "2", title: "Udstilling", ongoing: true, startsAt: "2026-11-01T10:00:00" },
    ] }, "2026-11-21");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: "billetto:1", time: "11:00", endTime: "13:30", priceMin: 50, priceMax: 80, times: ["11:00", "11:30"] });
  });

  test("billetto: the point, the whole text, sold out, and a time that is another date's", () => {
    const event = { id: "1", title: "A", startsAt: "2026-11-21T20:00", endsAt: null, description: "Cut sho", text: "The whole text.", onSale: true, soldOut: true, point: { lat: 55.68, lng: 12.57 }, timeMayDiffer: true };
    expect(itemsOf("billetto", { events: [event] }, "2026-11-21")[0]).toMatchObject({ point: { lat: 55.68, lng: 12.57 }, extra: { description: "The whole text.", onSale: false, timeMayDiffer: true } });
    const plain = itemsOf("billetto", { events: [{ ...event, text: null, soldOut: false, point: null, timeMayDiffer: false }] }, "2026-11-21")[0]!;
    expect(plain).toMatchObject({ extra: { description: "Cut sho", onSale: true } });
    expect([plain.point, plain.extra.timeMayDiffer]).toEqual([undefined, undefined]);
    expect(itemsOf("billetto", { events: [{ ...event, onSale: false, soldOut: false }] }, "2026-11-21")[0]!.extra.onSale).toBe(true);
    expect(N.cleanText("Kom og syng <3 Dørene åbner kl. 19 -> køb <b>billet</b><br/>")).toBe("Kom og syng <3 Dørene åbner kl. 19 -> køb billet");
  });

  test("billetto: an end the next morning is kept, one days away is not", () => {
    const end = (endsAt: string | null) => itemsOf("billetto", { events: [{ id: "1", title: "A", startsAt: "2026-11-21T20:00:00", endsAt }] }, "2026-11-21")[0]!.endTime;
    expect(end("2026-11-22T02:00:00")).toBe("02:00");
    expect(end("2026-11-23T02:00:00")).toBeNull();
    expect(end("2026-11-22T21:00:00")).toBeNull();
    expect(end("2026-11-21T20:00:00")).toBeNull();
    expect(end(null)).toBeNull();
  });

  test("brugbyen: the date the row shows is kept beside the date it was found on", () => {
    expect(itemsOf("brugbyen", { events: [{ id: "9", title: "A", date: "2026-11-21", shownDate: "2026-11-18" }] }, "2026-11-21", "børn")[0]).toMatchObject({ date: "2026-11-21", extra: { shownDate: "2026-11-18" } });
  });

  test("brugbyen: the audience group is on the row; two groups of the same event become one", () => {
    const e = { id: "9", title: "Spiludvikling", date: "2026-11-21", time: "10:00", timeMayDiffer: true };
    const merged = N.dedupe([...itemsOf("brugbyen", { events: [e] }, "2026-11-21", "børn"), ...itemsOf("brugbyen", { events: [e] }, "2026-11-21", "unge")]);
    expect(merged).toHaveLength(1);
    expect(merged[0]!.audience).toEqual(["børn", "unge"]);
    expect(merged[0]!.extra.timeMayDiffer).toBe(true);
  });

  test("teaterbilletter: a show with an age limit and a price range, other dates dropped", () => {
    const rows = itemsOf("teaterbilletter", { shows: [
      { title: "Peter Pan", date: "2026-11-21", time: "14:00", venue: "Teatret", priceMinDKK: 100, priceMaxDKK: 300, ageFrom: 6, bookingUrl: "https://t", premiere: true },
      { title: "Anden dag", date: "2026-11-22", time: "14:00" },
    ] }, "2026-11-21");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ kind: "show", priceText: "100–300 kr.", priceMin: 100, ageFrom: 6, audience: ["børn"], indoor: true, url: "https://t", extra: { premiere: true } });
  });

  test("teaterbilletter: sold out when Folketeatret's booking page says so (#230)", () => {
    const D = "2026-12-11";
    const show = { eventNo: 146001, title: "Omgivet af idioter", date: D, time: "17:00", venue: "Folketeatret", bookingUrl: "https://billet.folketeatret.dk/da/buyingflow/tickets/30513/" };
    const tixly = (o: object = {}) => ({ productionId: "30513", showId: "85640", date: D, time: "17:00", soldOut: true, cancelled: false, ...o });
    const onSale = (t: object[]) => itemsOf("teaterbilletter", { shows: [show] }, D, undefined, t as any)[0]!.extra.onSale;
    expect(onSale([tixly()])).toBe(false);
    expect(onSale([tixly({ soldOut: false })])).toBeUndefined();
    // another start, another production, no answer from Folketeatret
    expect(onSale([tixly({ time: "19:30" })])).toBeUndefined();
    expect(onSale([tixly({ productionId: "30514" })])).toBeUndefined();
    expect(itemsOf("teaterbilletter", { shows: [show] }, D)[0]!.extra.onSale).toBeUndefined();
  });

  test("teaterbilletter: sold out when Billetten's show of its eventNo at its start is (#230)", () => {
    const D = "2030-12-16";
    const show = (o: object = {}) => ({ eventNo: 146307, title: "PLANTED", date: D, time: "14:00", bookingUrl: "https://www.teaterbilletter.dk/link/eventcode/EV1", ...o });
    const billetten = (o: object = {}) => ({ eventNo: 146307, showNo: 9, date: D, time: "14:00", soldOut: true, fewLeft: false, ...o });
    const onSale = (b: object[], shows = [show()]) => itemsOf("teaterbilletter", { shows }, D, b as any).map((i) => i.extra.onSale);
    expect(onSale([billetten()])).toEqual([false]);
    expect(onSale([billetten({ soldOut: false, fewLeft: true })])).toEqual([undefined]);
    // the eventNo's only Billetten show that date, at another time (teaterbilletter 20:00, Billetten 19:30)
    expect(onSale([billetten({ time: "19:30" })], [show({ time: "20:00" })])).toEqual([false]);
    // not when the eventNo has two shows that date at teaterbilletter: only the one at Billetten's time
    expect(onSale([billetten({ time: "19:30" })], [show({ time: "14:00" }), show({ time: "19:30" })])).toEqual([undefined, false]);
    // nor when Billetten has two that date, none at its start
    expect(onSale([billetten({ time: "12:00" }), billetten({ time: "19:30" })])).toEqual([undefined]);
    // another eventNo, another date: unmatched, so no onSale
    expect(onSale([billetten({ eventNo: 146308 })])).toEqual([undefined]);
    expect(onSale([billetten({ date: "2030-12-17" })])).toEqual([undefined]);
    expect(teaterbilletterSoldOut(show(), [billetten()], undefined)).toBe(true);
  });

  test("absalon: sold out when Understory's times of its experiences at its start have no seat left (#141)", () => {
    const D = "2030-12-11";
    const ev = (o: object = {}) => ({ title: "PLANTED", date: D, time: "17:00", experienceIds: ["e1"], ...o });
    const slot = (o: object = {}) => ({ experienceId: "e1", date: D, time: "17:00", soldOut: true, ...o });
    const onSale = (e: object, slots?: object[]) => itemsOf("absalon", { events: [e] }, D, slots as any)[0]!.extra.onSale;
    expect(onSale(ev(), [slot()])).toBe(false);
    expect(onSale(ev(), [slot({ soldOut: false })])).toBeUndefined();
    // the date's only time, though it starts at another hour
    expect(onSale(ev(), [slot({ time: "18:00" })])).toBe(false);
    // two times that day, none at its start: unknown
    expect(onSale(ev(), [slot({ time: "12:00" }), slot({ time: "18:00" })])).toBeUndefined();
    // two experiences at its start (two levels): sold out only when both are
    expect(onSale(ev({ experienceIds: ["e1", "e2"] }), [slot(), slot({ experienceId: "e2", soldOut: false })])).toBeUndefined();
    expect(onSale(ev({ experienceIds: ["e1", "e2"] }), [slot(), slot({ experienceId: "e2" })])).toBe(false);
    // the date's only time is not another occurrence's of the same post that day: only the one at that time is sold out
    const two = itemsOf("absalon", { events: [ev({ time: "15:00" }), ev({ time: "16:15" })] }, D, [slot({ time: "16:15" })] as any);
    expect(two.map((i) => i.extra.onSale)).toEqual([undefined, false]);
    // another experience, another date, no ids, no answer from Understory
    expect(onSale(ev(), [slot({ experienceId: "e9" })])).toBeUndefined();
    expect(onSale(ev(), [slot({ date: "2030-12-12" })])).toBeUndefined();
    expect(onSale(ev({ experienceIds: [] }), [slot()])).toBeUndefined();
    expect(onSale(ev(), undefined)).toBeUndefined();
  });

  test("absalon: free events and the ude-af-huset category", () => {
    const [r] = itemsOf("absalon", { events: [{ title: "Fællesspisning", date: "2026-11-21", time: "18:00", free: false, price: "75 kr.", categories: ["ude-af-huset"] }] }, "2026-11-21");
    expect(r).toMatchObject({ priceMin: 75, indoor: false });
  });
});

describe("descriptions", () => {
  const D = "2026-11-28";
  test("cleaned: entities decoded, tags and whitespace collapsed", () => {
    const [r] = itemsOf("kultunaut", { events: [{ id: "1", title: "T", date: D, time: "10:00", genre: "Børn", description: "  Tr&aelig;f os &amp; spis &#8211; &quot;gratis&quot;&nbsp;kage\n\n<b>kl.</b>   10 &#x2013; 12  " }] }, D);
    expect(r!.extra.description).toBe('Træf os & spis – "gratis" kage kl. 10 – 12');
  });

  test("cut at a word boundary with an ellipsis, 300 characters at most", () => {
    const long = Array.from({ length: 80 }, (_, i) => `ord${i}`).join(" ");
    const [r] = itemsOf("absalon", { events: [{ title: "A", date: D, time: "10:00", description: long }] }, D);
    const d = r!.extra.description!;
    expect(d.length).toBeLessThanOrEqual(300);
    expect(d.length).toBeGreaterThan(250);
    expect(d.endsWith("…")).toBe(true);
    expect(long.startsWith(d.slice(0, -1))).toBe(true);
    expect(long[d.length - 1]).toBe(" "); // the cut fell on a space, not inside a word
    const exactly = "x".repeat(300);
    expect(itemsOf("absalon", { events: [{ title: "A", date: D, time: "10:00", description: exactly }] }, D)[0]!.extra.description).toBe(exactly);
  });

  test("an empty or missing description is absent, never an empty string", () => {
    const [r] = itemsOf("kulturkbh", { events: [{ title: "A", date: D, time: "10:00", description: "  ", type: "film" }] }, D);
    expect(r!.extra.description).toBeUndefined();
  });

  test("kulturkbh: description, category, venue, price text, free", () => {
    const [r] = itemsOf("kulturkbh", { events: [{ date: D, time: "13:00", type: "udstilling", title: "Stencilworkshop", description: "Lav din egen streetart.", venue: "Københavns Museum", price: "Se billetsiden", free: null, url: "https://k" }] }, D);
    expect(r).toMatchObject({ venue: "Københavns Museum", priceText: "Se billetsiden", free: null, categories: ["udstilling"], extra: { description: "Lav din egen streetart." } });
  });

  test("billetto: description, category and subcategory, venue, price range", () => {
    const [r] = itemsOf("billetto", { events: [{ id: "5", title: "Quiz", startsAt: `${D}T19:00:00`, description: "Pubquiz &amp; øl.", category: "Music", subcategory: "Quiz", venue: "Baren", priceRange: "50-80 kr.", price: 50, free: false }] }, D);
    expect(r).toMatchObject({ venue: "Baren", priceText: "50-80 kr.", free: false, categories: ["Music", "Quiz"], extra: { description: "Pubquiz & øl." } });
  });

  test("kultunaut: description, genres as categories, children's genre as audience", () => {
    const [r] = itemsOf("kultunaut", { events: [{ id: "2", title: "Toddlerhold", date: D, time: "08:00", genre: "Andet motionstilbud, Børn", description: "Begynder 3-6 år.", venue: "Skatepark" }] }, D);
    expect(r).toMatchObject({ categories: ["Andet motionstilbud", "Børn"], audience: ["børn"], venue: "Skatepark", extra: { description: "Begynder 3-6 år." } });
  });

  test("kultunaut: several showings are kept as times, with the last one's end", () => {
    const row = { id: "3", title: "T", date: D, time: "15:30", endTime: "18:30" };
    const times = [{ time: "15:30", endTime: "18:30" }, { time: "19:30", endTime: "22:30" }];
    const [two] = itemsOf("kultunaut", { events: [{ ...row, times }] }, D);
    expect(two).toMatchObject({ time: "15:30", times: ["15:30", "19:30"], endTimes: ["18:30", "22:30"], endTime: "22:30" });
    const [one] = itemsOf("kultunaut", { events: [{ ...row, times: times.slice(0, 1) }] }, D);
    expect(one).toMatchObject({ time: "15:30", endTime: "18:30" });
    expect(one!.times).toBeUndefined();
  });

  test("brugbyen: the ribbon says cancelled or sold out", () => {
    const extra = (ribbon: string | null) => itemsOf("brugbyen", { events: [{ id: "1", title: "T", date: D, ribbon }] }, D, "voksne")[0]!.extra;
    expect(extra("Aflyst").cancelled).toBe(true);
    expect(extra("Udsolgt").onSale).toBe(false);
    for (const other of ["Få billetter", null]) expect(extra(other)).not.toContainAnyKeys(["cancelled", "onSale"]);
  });

  test("teaterbilletter: the venue's point, or none", () => {
    const show = { title: "Peter Pan", date: D, time: "14:00", venue: "Teatret" };
    const points = itemsOf("teaterbilletter", { shows: [{ ...show, point: { lat: 55.68, lng: 12.57 } }, { ...show, point: null }, show] }, D).map((r) => r.point);
    expect(points).toEqual([{ lat: 55.68, lng: 12.57 }, null, null]);
  });

  test("absalon: description, categories, venue, price", () => {
    const [r] = itemsOf("absalon", { events: [{ title: "Yoga", date: D, time: "09:30", categories: ["Bevægelse", "Yoga"], price: "75 kr.", free: false, venue: "Folkehuset Absalon", description: "Alle niveauer." }] }, D);
    expect(r).toMatchObject({ categories: ["Bevægelse", "Yoga"], venue: "Folkehuset Absalon", priceText: "75 kr.", extra: { description: "Alle niveauer." } });
  });

  test("teaterbilletter: teaser (or subtitle) and description joined, genre, age, audience, price", () => {
    const row = { title: "Peter Pan", category: "Teater", subCategory: "Børneteater", date: D, time: "14:00", venue: "Teatret", priceMinDKK: 100, priceMaxDKK: 300, ageFrom: 5, url: "https://t" };
    const [a] = itemsOf("teaterbilletter", { shows: [{ ...row, teaser: "Et flyvende eventyr", description: "Peter tager Wendy med til Ønskeland." }] }, D);
    expect(a).toMatchObject({ categories: ["Teater", "Børneteater"], audience: ["børn"], ageFrom: 5, priceText: "100–300 kr.", free: false, extra: { description: "Et flyvende eventyr Peter tager Wendy med til Ønskeland." } });
    const [b] = itemsOf("teaterbilletter", { shows: [{ ...row, subtitle: "Musical" }] }, D);
    expect(b!.extra.description).toBe("Musical");
    expect(itemsOf("teaterbilletter", { shows: [row] }, D)[0]!.extra.description).toBeUndefined();
  });

  test("kglteater: description, genre, venue, age, price", () => {
    const [r] = itemsOf("kglteater", { shows: [{ title: "Evita", genre: "Musical", date: D, time: "12:00", stage: "Operaen", venue: "Det Kongelige Teater", priceMinDKK: 200, ageFrom: 12, description: "Musical om Eva Peron." }] }, D);
    expect(r).toMatchObject({ categories: ["Musical"], venue: "Operaen", priceText: "fra 200 kr.", ageFrom: 12, extra: { description: "Musical om Eva Peron." } });
  });

  test("visitorservice: description, category, venue, price, free", () => {
    const [r] = itemsOf("visitorservice", { markets: [{ id: "1", name: "Julemarked", price: "Gratis", free: true, venue: "Remisen", description: "Julemarked med håndværk og gløgg.", home: "https://planted-marked.example/", days: [{ date: D, time: "10:00", endTime: "17:00" }] }] }, D);
    expect(r).toMatchObject({ categories: ["Julemarked"], venue: "Remisen", priceText: "Gratis", free: true, extra: { description: "Julemarked med håndværk og gløgg.", home: "https://planted-marked.example/" } });
  });

  test("an event page's link to the organiser is kept with the page", async () => {
    const { toPage } = await import("../../src/collect/pages");
    expect(toPage({ home: "https://planted.example/b/1" }).page!.home).toBe("https://planted.example/b/1");
    expect(toPage({}).page!.home).toBeNull();
  });

  test("visitorservice: a market whose page names no place has the one its text names", () => {
    const [r] = itemsOf("visitorservice", { markets: [{ id: "2", name: "Planted Julemarked", description: "Stemningsfuldt julemarked på Frederiksberg Rådhusplads", days: [{ date: D, time: "11:00", endTime: "17:00" }] }] }, D);
    expect(r!.venue).toBe("Frederiksberg Rådhusplads");
    const at = (text: string | null) => placeInText(text);
    expect([at("Julemarked på pladsen foran kirken"), at("Hygge på Planted Torv. Gløgg."), at(null), at("Julemarked på Kgs. Nytorv"), at("Følg os på Instagram og kom til julemarked på Planted Plads"), at("På Frederiksberg Rådhusplads finder du boderne"), at("julemarked på&nbsp;<strong>Planted Torv</strong>"), at("Køb billet på Billetto")]).toEqual([null, "Planted Torv", null, "Kgs. Nytorv", "Planted Plads", "Frederiksberg Rådhusplads", "Planted Torv", null]);
    const [empty] = itemsOf("visitorservice", { markets: [{ id: "3", name: "Planted", venue: "", description: "Marked på Planted Torv", days: [{ date: D, time: "11:00", endTime: "17:00" }] }] }, D);
    expect(empty!.venue).toBe("Planted Torv");
  });

  test("brugbyen: the list has no description, so there is none", () => {
    const [r] = itemsOf("brugbyen", { events: [{ id: "9", title: "Åben hal", venue: "Korsgadehallen", date: D, time: "09:00", ribbon: "Gratis", dateText: "Lør. 28. nov." }] }, D, "børn");
    expect(r!.extra.description).toBeUndefined();
    expect(r).toMatchObject({ venue: "Korsgadehallen", audience: ["børn"] });
  });
});

test("a subscription is no event, from any source; a concert that also has subscribers is", () => {
  const titles = (list: string[]) => N.dedupe(itemsOf("billetto", { events: list.map((title, i) => ({ id: String(i), title, startsAt: "2027-01-01T12:00" })) }, "2027-01-01")).map((i) => i.title);
  expect(titles(["Fire koncerter med Akademisk Orkester og Kor i 2027 - årsabonnement", "Årskort 2027", "Sæsonkort, forår", "Abonnement: fem foredrag", "Season Pass 2027"])).toEqual([]);
  const kept = ["Abonnementskoncert: Mahler 5", "Omvisning, gratis med årskort", "Nytårskoncert"];
  expect(titles(kept)).toEqual(kept);
});
