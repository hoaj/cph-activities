---
name: find-missing-events
description: Use when looking for events a city's map (https://kbh.hvaskerder.dk, https://svendborg.hvaskerder.dk) lacks, to find the sources it is missing, or when the maintainer asks for a Facebook check ("fb tjek") of a city. Compares what Facebook's Discover events shows the maintainer in that city with the map's next 14 days, groups what is missing by host, and decides per host between a new website source (add-site), a Facebook page to follow, or nothing. Run it every month or two, and after a season changes.
---

# Find missing events

The map can only be checked against what it shows: the next 14 days (`server/src/collect/schedule.ts`). An event further out may simply not have been collected yet, so only the city's own municipalities (in Copenhagen Københavns and Frederiksberg Kommune, in Svendborg Svendborg Kommune) and those 14 days count.

## 1. Read Facebook's events

Facebook's [Discover events](https://www.facebook.com/events?source=46&action_history=null) shows what is on near the maintainer, signed in. Attach to the maintainer's own Chrome in the background with the `playwright-cli` skill (`PLAYWRIGHT_MCP_BACKGROUND=1 playwright-cli attach --extension=chrome --session=fbevents`).

Discover follows where the maintainer is, so the address below names the city by its `location_id`: Copenhagen `109653395718995`, Svendborg `105692946132181`. Without it a holiday on Funen gives Odense's events. For another city, choose it under «My location» on the Discover page and read the id from the address.

Read one day at a time: a custom range of a single day loads that day's whole list, where «This week» and «Next week» stop long before the end. The tab stays hidden, and a hidden tab neither runs animation frames nor sees the list's end, so the list never loads more; the script below makes the page believe it is visible and fires the list's IntersectionObserver itself. `playwright-cli -s=fbevents --raw run-code --filename=<file>` with this, once per day, `<prev>` being the day before (Copenhagen midnight is 23:00 UTC):

```js
async page => {
  await page.addInitScript(() => {
    window.requestAnimationFrame = cb => setTimeout(() => cb(performance.now()), 16); window.cancelAnimationFrame = id => clearTimeout(id);
    Object.defineProperty(Document.prototype, 'visibilityState', { get: () => 'visible' }); Object.defineProperty(Document.prototype, 'hidden', { get: () => false }); Document.prototype.hasFocus = () => true;
    const all = new Set();
    window.IntersectionObserver = class { constructor(cb) { this.cb = cb; this.t = new Set(); all.add(this); } observe(el) { this.t.add(el); } unobserve(el) { this.t.delete(el); } disconnect() { this.t.clear(); } takeRecords() { return []; } };
    window.__fireIO = () => { for (const o of all) { const es = [...o.t].filter(el => el.isConnected).map(el => { const r = el.getBoundingClientRect(); return { target: el, isIntersecting: true, intersectionRatio: 1, boundingClientRect: r, intersectionRect: r, rootBounds: null, time: performance.now() }; }); if (es.length) { try { o.cb(es, o); } catch (e) {} } } };
  });
  await page.goto('https://www.facebook.com/events/?date_filter_option=CUSTOM_DATE_RANGE&discover_tab=CUSTOM&location_id=109653395718995&start_date=<prev>T23%3A00%3A00.000Z&end_date=<prev>T23%3A00%3A00.000Z');
  await page.waitForTimeout(5000);
  const n = () => page.evaluate(() => document.querySelectorAll('[role=main] a[href*="/events/"]').length);
  let last = -1, same = 0;
  for (let i = 0; i < 80 && same < 4; i++) { await page.evaluate(() => { window.scrollTo(0, document.body.scrollHeight); window.__fireIO(); }); await page.waitForTimeout(1800); const c = await n(); same = c === last ? same + 1 : 0; last = c; }
  return await page.evaluate(() => {
    const out = {};
    for (const a of document.querySelectorAll('[role=main] a[href*="/events/"]')) {
      const m = a.href.match(/\/events\/(\d+)/); if (!m) continue;
      let el = a; for (let k = 0; k < 6 && el.parentElement; k++) { el = el.parentElement; if (el.innerText.split('\n').length >= 3) break; }
      if (!out[m[1]] || el.innerText.length > out[m[1]].length) out[m[1]] = el.innerText.trim();
    }
    return JSON.stringify(out);
  });
}
```

A card's lines are its start («Tomorrow at 4 PM», «This Sunday at 7 PM», «Tue, Dec 22 at 3 PM»), its title and its place; a day takes about a minute. In a hidden tab Playwright's own clicks time out: click with `el.click()` inside `page.evaluate`.

In a small town the days are nearly empty (Svendborg: 0 to 2 events a day) and leave out much, so follow Facebook's own suggestions too: open each event the days gave (`https://www.facebook.com/events/<id>/`), scroll to the end, and read the cards under «Suggested events» and the host under «Meet your host». Open the new ones in the city the same way, until a round gives nothing new; in Svendborg that took three rounds and found most of the hosts. The same address without the dates (`https://www.facebook.com/events/?discover_tab=RECOMMENDED&location_id=<id>`) lists the months ahead, but for all of Funen and beyond.

Detach when done (`playwright-cli -s=fbevents detach --close-tabs`).

## 2. Compare with the map

Download the 14 days as the add-site skill's step 2 does (start, title, place, sources). Then, per Facebook event:

- **Leave out** what is outside the city (in Copenhagen a postcode other than 1000–2000, 2100, 2150, 2200, 2300, 2400, 2450, 2500, 2700 and 2720; Malmö, Roskilde, Lyngby, Gentofte and the like), online, members only (a study board's Christmas lunch, an annual meeting) or no event at all (a ticket offer for Tivoli).
- **Found** when the map has it on the same day: a close title, or the same place and a title that shares its distinctive words. Titles differ between sources ("The Ocean // Lille VEGA // 18. december - Få billetter!" is "The Ocean"; Culture Box calls Elevate's Bass Rave "FROM A-Z"), so look at the near misses by hand.
- **Missing** is the rest. Before you call one missing at a source the map already has, look at that source's own answer for the day: it may have been added after the day was last collected (the days after tomorrow are collected once a night). For a host with events after the 14 days, ask the broad calendars for its next two months (`kultunaut event list --city <city>`): it may already be covered, under the house's name rather than the host's.

## 3. From missing events to sources

Group the missing events by host. When the card gives only an address, open one of its events and read «Event by» and the ticket link. For each host with events the map should have:

1. **Its own calendar** (its website, or a booking page it links to) that lists the events with dates: a new source, through the add-site skill. Read the site's terms and robots.txt first; terms that forbid automated reading or showing the events elsewhere end it there.
2. **Only Facebook:** add the page to `server/cities/<city>/facebook-pages.json`, after `facebook event list --page <page>` has read it signed out. Compare a few of its dates with the host's own website, where it has one. When a card gives a name and no address, or the host's name stands for the place, add the house to the city's `places.json`. Bars often hide their page from visitors who are not signed in (an age limit); those cannot be followed.
3. **Neither:** note it below, to look at again next time.

## Runs

**11 December 2026.** 645 Facebook events in the 14 days; 482 of them not clearly outside the two municipalities, of which the map had about 200. Added: four Facebook pages (Left Hand Path, Den Anden Side, Module, Meat City Music Club: #217) and five sites: Copenhagen Salsa Academy (#218), ICC Improv Comedy (#219), The Pond (#220), Rört (#221) and Jernbanecaféen (#222).

Not added, to look at again:

- Fever's Candlelight concerts (feverup.com): its terms forbid automated reading and showing the events elsewhere, without written permission.
- Facebook pages hidden from visitors who are not signed in: Dispensary (DispensaryKBH), Club Mambo, Peders (pederscph), Copenhagen Downtown Hostel (copenhagendowntown).
- No calendar of their own: Proud Mary Pub (its page lists only the next 20, mostly football), Bar' Godt, Skamløs Bar, Random Encounters (improv at Kompasset), Royal Garden's afternoon tea, Hyggenygge.
- Partner dance socials across many small hosts (Bachata House, Latin Vibes, Cph4Water, El Puerto Tango, Tango-CPH, Swingshoes, Forsøgsstationen, 5Rhythms): together about 20 events in the 14 days, each host only a few.
- Rört's daily morning café and open sauna and RUN X SAUNA are on Facebook only (rortcph); the café is more opening hours than events.
- Templet (Red Warszawa) is in Lyngby, outside the map.

**16 December 2026.** Read one day at a time in a hidden tab (the new step 1): 725 Facebook events in the 14 days, about 80 on a weekday before Christmas and 25–35 over Christmas. About 430 of them not clearly outside the two municipalities, of which the map had about 190. Most of the rest are one or two events per host.

- At sources the map has, nothing was missing from their own calendars. Absalon's and Culture Box's gaps are on Facebook only, where Absalon's recurring events repeat old dates. Rört's Slow Dance & Touch (24/12) and its herbal sauna at Vermundsgade 13 are only in Rört's booking system (rort.yogo.dk), not on the «What's on» page the rort source reads.
- Own calendars, not yet sources: Citizen Comedy Club (citizencph.dk/upcoming-events, schema.org Event in the HTML; 7 in the 14 days), Folkekirken for Internationals (kobenhavnsstift.dk/ffi/calendar, an Elfsight widget; 7, of which kultunaut brings 2), Musikforeningen 5-øren (WordPress The Events Calendar API; 1 here, 14 ahead), Bartof Café's stand-up and Vinterjazz (bartofcafe.dk; 2), NOR nordic health house (nor.house/events, dates as free text; 3), Ballast Vesterbro (only its next quiz), Gravity Copenhagen (mostly large concerts months ahead).
- Weekly rules, no dated events: Copenhagen Downtown Hostel, Steel House, Proud Mary's weekly nights (its dated events are football), Hare Krishna's Sunday feast.
- House of Play: adult (kink and play parties, 21+), its terms forbid copying and its robots.txt blocks AI bots. Not added.
- Facebook only, and readable signed out: Tango Urquiza (8, mostly classes), Akroyoga København (4), Non Stop Bachata (3), Marmelade (JamCultureMusic, 3), Café Sonja's open food club (2). Hidden signed out: Club Mambo, Swing CPH (its tickets are single Nyx pages), besides those noted on 11 December.

**25 December 2026.** Read with Copenhagen as the place (step 1), which leaves out most of what is outside the two municipalities: 290 Facebook events in the 14 days, 4 to 35 a day over Christmas. The map had at least 111; about 80 of the rest are tourist tickets, astrology readings, online or church events. Added, ten Facebook pages, each readable signed out: Copenhagen Comedy Scene (61577771608348, No Stress on Wednesdays), Brøchner Hotels (live music), El Puerto Tango, Café Sonja, Kulturhuset Islands Brygge, Daisy Kunstbar (61550694729364), Steel House, Bachata House, CI Cph (Forsøgsstationen) and Pop-up Comedy CPH (61586798099772, Bar' Godt).

Not added, to look at again:

- Nyx (tickets.nyxapp.net) sells the tickets of Swing, Hive, Club Mambo, Alexandrahus, Dorsia, Chateau Motel and Mirror, and its sitemap lists them all, but its terms (§4.5.6) forbid crawling and scraping without permission. Hive's own hivecph.dk/copenhagen/event listed nothing that day.
- Hidden signed out: Swing CPH, Hive (hivecph), Fantom Bar (fantombarcph2200), Artlightcph.
- Own calendar, not yet a source: Salsa LA-Style (salsalastyle.dk/events/all.ics, robots.txt allows all; 2 in the 14 days, about 2 a month).
- One event or little more: All-Dayer KBH (AllDayerdancelisten), Bas Under Buen, Victoria Pub, Beta Boulders West's queer meetup, Sweet Burlesque's Friday Grooves (sweetburlesque.dk/grooves has them too).
- At sources the map has, on Facebook only or not looked up in their own calendars: RUST's Emergenza semifinal (7/1), Stengade's Sound Sessions (5/1), Module's Enter the Black Lodge (7/1).

**25 December 2026, New Year's Eve only.** The events search, not Discover: `https://www.facebook.com/events/search/?q=<word>&filters=<base64>`, where the base64 is of `{"rp_events_location:0": "{\"name\":\"filter_events_location\",\"args\":\"109653395718995\"}", "filter_events_date_range:0": "{\"name\":\"filter_events_date\",\"args\":\"2026-12-31~2026-12-31\"}"}` (Copenhagen, one day). 16 words for 31 December and 6 for 1 January (nytårsaften, NYE, 2027, fest, party, bar, koncert, …) found far more for the day than Discover lists; a few are still from the rest of the country. Added, 22 pages, each readable signed out and open to everyone: ÅBEN Kødbyen, Alexandrahus (61587537715359), Halo Club, Rolezin, Café Globen, Cafe Runddelen (100064221723239), Tango Urquiza, Couloir, Café Grotten (100066928325022), Norrlyst, Montre (61595623761631), Lilac (61591587211884), Lou, Sparta, Trailman, Broens Street Food, Havguset, Yoga Corner (61597776293494), Blå himmel Yoga, Mere Dans Mere Dig, Folkekirken Vesterbro and Michael Beck.

Not added:

- Hidden signed out: Sjus Bar, Guldhornene, Tyrolia, Rabalder and Da Vinci (Gothersgade), Old Irish Pub (both), The Scottish Pub, Liam's Pub, Skamløs, Escobar, Luke's Bar, Peders, Club Mambo, Minglr.
- Not open to everyone: the parties of the halls of residence (IKOL, Egmont, Otto Mønsted, Amagerkollegiet), Krogerup's old pupils, Kitsune's cosplay guild, FredSIF.

**26 December 2026, Svendborg.** The first run there. Discover gave 11 events in the 14 days, its list without dates 718 for all of Funen and beyond (about 60 of them in Svendborg Kommune, half at Borgerforeningen), and three rounds of suggestions the rest. The events search of 25 December gave no result for any word or city this time. Added, eight Facebook pages, each readable signed out: Kong Volmer (KongVolmerSvendBorg), Practice Yoga with Sofiya (61551653829411), JunoJuno (61573030755042), Morgensang i Svendborg, Tåsinge Frugthave (oplevelseshave), Tåsinge Håndboldklub (taasingehk), Svendborg Bigband (100063597096150) and AUTO in Ulbølle (autoulbolle).

Already on the map from other sources, though Facebook's host is another name: BaggårdTeatret (KultuNaut has it as Rottefælden), Svendborgsund Bryghus (sundbryg), Eventfabrikken, Danmarks Forsorgsmuseum, VisitSvendborg's Kyndelmisse, KreaKnud, Sydfyns Musikforening and the library's Skaklørdag (KultuNaut).

Not added, to look at again:

- Hidden signed out: Krudthuset (its fireworks evening on 28 December had 400 interested), Vin&Vin Svendborg (tastings in Svendborg Bycenter), Bogholderiet (its events are in the kammerateriet source).
- BaggårdTeatret's page (baggaardteatret) is readable, but gives Slinger i valsen on 8–10 February, where the theatre's own site says 8–10 March, and the reading club of 6 January at the theatre, where it is at the library.
- Modersmål (modersmaal): its events name the festival as the place.
- One event or little more: a satire evening at Møllergade 44B (10/1), Tved Boldklub, Svendborg Rideklub.
