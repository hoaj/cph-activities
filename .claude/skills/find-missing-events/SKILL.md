---
name: find-missing-events
description: Use when looking for events the map at https://cph-activities-production.up.railway.app lacks, to find the sources it is missing. Compares what Facebook's Discover events shows the maintainer in Copenhagen with the map's next 14 days, groups what is missing by host, and decides per host between a new website source (add-site), a Facebook page to follow, or nothing. Run it every month or two, and after a season changes.
---

# Find missing events

The map can only be checked against what it shows: the next 14 days (`server/src/collect/schedule.ts`). An event further out may simply not have been collected yet, so only Københavns and Frederiksberg Kommune and those 14 days count.

## 1. Read Facebook's events

Facebook's [Discover events](https://www.facebook.com/events?source=46&action_history=null) shows what is on near the maintainer, signed in. Attach to the maintainer's own Chrome with the `playwright-cli` skill (`playwright-cli attach --extension=chrome --session=fbevents`), and open the page.

Discover without a date filter is mostly months ahead. Choose each of «Today», «Tomorrow», «This weekend», «This week» and «Next week» under «Any date» in turn, scroll each about 35 times, and keep every card. `playwright-cli -s=fbevents --raw run-code --filename=<file>` with this, once per option:

```js
async page => {
  await page.goto('https://www.facebook.com/events?source=46&action_history=null');
  await page.waitForTimeout(3000);
  await page.getByText('Any date', { exact: true }).click();
  await page.getByText('<option>', { exact: true }).last().click();
  await page.waitForTimeout(3000);
  for (let i = 0; i < 35; i++) { await page.mouse.wheel(0, 4000); await page.waitForTimeout(1200); }
  return await page.evaluate(() => {
    const out = {};
    for (const a of document.querySelectorAll('a[href*="/events/"]')) {
      const m = a.href.match(/\/events\/(\d+)/); if (!m) continue;
      let el = a; for (let k = 0; k < 6 && el.parentElement; k++) { el = el.parentElement; if (el.innerText.split('\n').length >= 3) break; }
      if (!out[m[1]] || el.innerText.length > out[m[1]].length) out[m[1]] = el.innerText.trim();
    }
    return JSON.stringify(out);
  });
}
```

A card's lines are its start («Tomorrow at 4 PM», «This Sunday at 7 PM», «Tue, Dec 15 at 3 PM»), its title and its place. «Next week» ends on Sunday, so the last days of the 14 are thin; «Custom date range» covers them. Detach when done (`playwright-cli -s=fbevents detach --close-tabs`).

## 2. Compare with the map

Download the 14 days as the add-site skill's step 1 does (start, title, place, sources). Then, per Facebook event:

- **Leave out** what is outside the two municipalities (a postcode other than 1000–2000, 2100, 2150, 2200, 2300, 2400, 2450, 2500, 2700 and 2720; Malmö, Roskilde, Lyngby, Gentofte and the like), online, members only (a study board's Christmas lunch, an annual meeting) or no event at all (a ticket offer for Tivoli).
- **Found** when the map has it on the same day: a close title, or the same place and a title that shares its distinctive words. Titles differ between sources ("The Ocean // Lille VEGA // 18. december - Få billetter!" is "The Ocean"; Culture Box calls Elevate's Bass Rave "FROM A-Z"), so look at the near misses by hand.
- **Missing** is the rest. Before you call one missing at a source the map already has, look at that source's own answer for the day: it may have been added after the day was last collected (the days after tomorrow are collected once a night).

## 3. From missing events to sources

Group the missing events by host. When the card gives only an address, open one of its events and read «Event by» and the ticket link. For each host with events the map should have:

1. **Its own calendar** (its website, or a booking page it links to) that lists the events with dates: a new source, through the add-site skill. Read the site's terms and robots.txt first; terms that forbid automated reading or showing the events elsewhere end it there.
2. **Only Facebook:** add the page to `server/data/facebook-pages.json`, after `facebook event list --page <page>` has read it signed out. Bars often hide their page from visitors who are not signed in (an age limit); those cannot be followed. Signed out, Facebook shows only a page's 8 soonest events, so a page with an event every day shows only the next week.
3. **Neither:** note it below, to look at again next time.

## Runs

**11 December 2026.** 645 Facebook events in the 14 days; 482 of them not clearly outside the two municipalities, of which the map had about 200. Added: four Facebook pages (Left Hand Path, Den Anden Side, Module, Meat City Music Club: #217) and five sites: Copenhagen Salsa Academy (#218), ICC Improv Comedy (#219), The Pond (#220), Rört (#221) and Jernbanecaféen (#222).

Not added, to look at again:

- Fever's Candlelight concerts (feverup.com): its terms forbid automated reading and showing the events elsewhere, without written permission.
- Facebook pages hidden from visitors who are not signed in: Dispensary (DispensaryKBH), Club Mambo, Peders (pederscph), Copenhagen Downtown Hostel (copenhagendowntown).
- No calendar of their own: Proud Mary Pub (its page lists only the next 20, mostly football), Bar' Godt, Skamløs Bar, Random Encounters (improv at Kompasset), Royal Garden's afternoon tea, Hyggenygge.
- Partner dance socials across many small hosts (Bachata House, Latin Vibes, Cph4Water, El Puerto Tango, Tango-CPH, Swingshoes, Forsøgsstationen, 5Rhythms): together about 20 events in the 14 days, each host only a few.
- Rört's daily morning café and open sauna and RUN X SAUNA are on Facebook only (rortcph), and would fill its 8 soonest events.
- Templet (Red Warszawa) is in Lyngby, outside the map.
