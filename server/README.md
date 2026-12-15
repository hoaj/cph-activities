# cph-activities server

The public map website of Copenhagen events, under construction ([the map](https://github.com/hoaj/cph-activities/issues/65)). It collects the sources into a store, and serves the page, the days' events and the map from it. It is not deployed yet. Where things go is decided on [Where does the code live](https://github.com/hoaj/cph-activities/issues/71).

The server that was here before, and the planner, are at the tag [`mcp-server-last`](https://github.com/hoaj/cph-activities/tree/mcp-server-last).

| Folder | What |
|---|---|
| `src/collect` | The collector and its schedule, `fetchDay` (one source, one day), normalising, event pages, the Drift filer. |
| `src/store` | What has been collected, the analyses, and the archive, in SQLite. |
| `src/archive.ts` | Each past day's events, kept before its rows are pruned. |
| `src/events` | Rows to events: `toEvents(rows, day)`, pure. |
| `src/places` | Each house's point and area, and the places of a day. |
| `src/analyse` | What an LLM reads out of each event, once: the prompt, the key, the step. |
| `src/api` | A day as the page gets it. |
| `judge` | The weekly judge of the analysis: a routine on claude.ai, its prompt and settings. |
| `src/site.ts`, `src/assets.ts` | The page bundled at start, the map's files, and how what is in memory is sent. |
| `web` | The page. `model.ts` is what it says, pure; `map.ts` the map; `app.ts` the rest. |
| `public` | The logo. |
| `data` | The twelve areas, the S-train and Metro stations and lines, the hand-made table of places, the Facebook pages to follow (`facebook-pages.json`), and the pin of the map data (below). |
| `tests/fixtures/snapshot.json` | A recording of public listings for 18, 21 and 22 Nov 2026 in `Item` shape, with rows of two sources the website does not use (wannasport, dmi's weather). Its teaterbilletter times are corrected by the hour that source was read wrong by then (#95). |

A PR that changes only this folder, `GLOSSARY.md` or the root `README.md` needs no version bump.

## What it serves

| Route | What |
|---|---|
| `GET`/`HEAD /healthz` | `200 ok`. Starts no Chrome and calls no source; not logged. |
| `GET`/`HEAD /`, `/assets/*`, `/fonts/*` | The page. Its files' names change with their content, so they are kept for good; the two fonts' do not. A Content-Security-Policy lets the page load and run nothing but what is here. |
| `GET`/`HEAD /api/days/<YYYY-MM-DD>` | One of the 14 days from today's (which begins at 05:00), whole, as `Day` in `src/api`; else `404`. `503` without `DATA_DIR`. |
| `GET /api/archive/<YYYY-MM-DD>` | A past day for the weekly judge ([`judge`](judge/README.md)): what the model read of each event and what it answered, never the rows. Only to `Authorization: Bearer <ARCHIVE_TOKEN>`, else `401`; `404` when the server has no `ARCHIVE_TOKEN`. |
| `GET`/`HEAD /map/<tag>/*` | The map data, with Range requests. Kept for good, since the tag changes with it. Not logged: one visit makes many. |
| `GET`/`HEAD /icon.svg`, `/icon.png` (512x512), `/icon-192.png`, `/favicon.ico` | The logo from `public/`, read once at start. `Cache-Control: public, max-age=86400`. |
| `GET`/`HEAD /i-dag`, `/i-morgen`, `/weekend`, `/gratis`, `/for-boern` (each also `?lang=en`) | The pages for search engines and AI answers (`src/seo.ts`): the events of today, tomorrow, the coming weekend, and the free and the children's of the next 7 days, made on the server, with schema.org `Event` and `FAQPage` data. Remade when a day they show changes. Without `DATA_DIR` they are `404`. |
| `GET`/`HEAD /robots.txt`, `/sitemap.xml`, `/llms.txt` | For crawlers: all allowed, the sitemap (the front page and each page above in both languages, with hreflang), and what the site is for an AI agent. |
| anything else | a bare `404`. |

Logs are JSON lines on stderr. Every line passes through a redactor that hides bearer tokens and the secret in an address of the retired server.

No limits on requests ([decided](https://github.com/hoaj/cph-activities/issues/84)).

## The page

From the [map-first design](https://claude.ai/artifact/6CqUKVQnJo3Yj7kwQ4P8L7) of 15 December 2026, which followed the [design of «Hvornår?» and «Hvad?»](https://claude.ai/artifact/Bgi1xUyMhETWF9TrncNQNP) of 10 December, and before it the [design](https://claude.ai/artifact/9eckNWWLPLJegkjTH36Tap) of earlier that month and the [first one](https://claude.ai/artifact/6tgqiBsYRqCVgWzVtfQFNN) of [#85](https://github.com/hoaj/cph-activities/issues/85). No framework: `Bun.build` bundles `web/` at start, in about half a second.

- **A day** (`src/api`) is made when it is asked for and kept until the store changes, and then for a minute more: it takes about 0.1 s, and the store changes twice a second while pages are read. An event's id is its lead row's and its start; nothing of `Event.rows` is sent, and only links to `http(s)` are.
- **The page** asks again every 10 minutes while it is seen. It compares times as Copenhagen's text ("2026-12-05T13:12"), so a visitor's own time zone does not matter.
- **«Læs mere»** goes to the organiser's own page when a source links to it (`home`: KultuNaut's «Se hjemmeside», Brug Byen's «Se eventet på …», a Christmas market's own site at Visitor Service), else to the lead's page, in the same tab; what is chosen is kept in the page's history entry, so back from it it is as it was. «Fundet hos» still names the sources. KultuNaut's and Brug Byen's pages are read once, so one read before the link was read keeps none.
- **«Meld fejl»** at the foot of an event opens GitHub's form for a new issue, filled in with the event and labelled `event-report`: the maintainer's way to report a wrong event. The map's round «!» button, by «Zoom ud» and the language, opens the same form for a bug or an event the page does not have, with the days and what was chosen. It needs a GitHub login, and GitHub sets the label only for someone who may triage the repo; the page sends nothing itself.
- **The map first.** It opens on today from now on, the whole city, every kind. Over the map's top left a pill has the days and the time («I dag / Fra nu af», «18.–20. dec. / Aften», «Alle 14 dage / Hele dagen») and a pin for the areas, with how many are chosen; each opens its box under the pill, and a press outside it, Escape or its «Vis N begivenheder» closes it. The days' box: the 14 days in a calendar of weeks, a day pressed is that day, and a second day pressed makes the days between a period; «Alle 14 dage» on the hint's line; and the time: «Fra nu af» (today only) and «Hele dagen», which is also what none chosen is, or one or more parts of the day (morning 05–10, day 10–17, evening 17–23, night 23–05). The areas' box: the whole city or one or more of its areas, each with how many there are in it; the map outlines the areas chosen and shows them all. Beside the map (on a phone under it) the overview: how many there are and when and where, the search, «Gratis», «For børn» and «For voksne» (what the analysis says is not for children, not only what is 18+; it and «For børn» turn each other off), and a chip for each category in its colour, each with how many it would show with what else is chosen; with none chosen all are shown. «Hvad betyder farverne?» opens a box with each category, what it holds and a box to tick. «For børn» opens a box first, «Hvor gamle er børnene?», with an age for each of <1, 1 to 11 and 12+: one pressed is one child's age, a second another child's, and the two are the youngest and the oldest (a press after two starts again). An event is shown when all the children can join: its `minAge` (none is 0) is at most the youngest's and its `maxAge` none or at least the oldest's; a `maxAge` under the `minAge` is read as none. One with neither age is shown only with «Vis også dem uden oplyst alder». «Alle børneevents, uanset alder» is «For børn» with no ages, and the flag says the ages chosen («For børn · 1–4 år»). The mark under an event says its ages when it has both («Børn 1–5»). Wider than a phone the list is under the overview, which stays at its top while it scrolls: what goes on already at the time's start, then «Kommende», what begins in it, by its start, then what has no time (each event's place on one line, cut with …; its card has it whole); opened, it begins at «Kommende», so what goes on already is a scroll up. More days than one are listed by day, and a pin's card then has its events under each day's name, as a time alone does not say which day. The pins follow what is chosen. «Meld fejl», «Vis hvor jeg er», «Zoom ud», «3D» and the language are round buttons in a row along the map's top; «Vis hvor jeg er» presses the map's own location button, which is hidden, and is faint while the place is looked for and off once the visitor has said no. «3D», only on Mapbox's map, which has buildings in 3D, and only while a place is open (elsewhere it would change nothing that is seen), is on until the visitor turns it off, and the browser remembers it: on, a pressed place is flown to, close, tilted and turned; off, struck through, the map only moves to it, as ours does, turned off while it is at a place the map lies flat, and turned on there it flies in. A pin under the mouse (not a finger) shows its place and its first three events over it, with the day too for all 14 days, so they are seen before the map flies there. A pin has its first event's category's colour and the number of its events. Zoomed out, the pins are dots with no number, a little closer smaller pins, so that many places close together do not crowd the map. The list of all 14 days is no longer than the room under it, and scrolls.
- **An event's own address:** each event has its own address while its card is open, `/?d=<its day>&e=<its id>`, so it can be shared. Opened, it shows that day's list with the event's card, everything chosen widened if that hid it; an event gone or a day past the 14 is the page as usual.
- **The search** (the magnifying glass in the overview) looks in the 14 days, whatever days, time and kinds are chosen, in the area chosen, and lists what it finds by day.
- **A place's coming days**: «<sted> alle dage» on a card asks for the 14 days and lists the place's events by day; the filters still apply, the day and the time do not. Its name, with the button that closes it, stays at the top while the list scrolls.
- **A price** is the source's own words when they hold a number: a lowest price read out of them may be an age ("Børn 3-7 115 kr.").
- **Old or missing:** a source whose last whole fetch of that date is more than 26 hours ago is named with the time, and one never fetched is named as missing.
- **On a phone** (760 px or narrower) the map ends under the sheet, as nothing can be drawn outside the tiles and a place behind the sheet could not be moved out. Under the map the sheet is the overview alone, at its own height, with no grip: «Liste» beside the count opens the list at the height of a pressed event's card (66 %), with the flags and the categories over it in one row that scrolls sideways, and «Kort» goes back. A pressed pin's card covers the overview and closed it is back. The sheet has four heights: the overview's; low; the card's, which the list and a place's coming days have too; and high, nearly the whole page, for the search above the keyboard. While «3D» is shown the pill leaves its calendar out, so that the buttons fit beside it. A card opened from the list is at its own height, with its pin above, and closed the sheet is as it was. While the sheet is dragged the map is as large as under the lowest sheet, made so once and drawn at once, and the right size again when it is let go: a map made another size is grey until it is drawn, so made so in every frame of a drag it flickered. To the search the sheet is at its height at once, with the keyboard. On a phone the map may show a little past the tiles, so that the whole city fits between its buttons and the sheet.
- **The map** is Mapbox's Standard style (no shops', stations' or roads' labels) when the server has `MAPBOX_TOKEN`, else ours (below). Either is a chunk of its own, loaded only when it is used; the S-train and Metro, the areas and the pins are the same on both (`web/map.ts`).
- **Without WebGL** the list is the page.
- **For a visitor's AI agent** (`web/webmcp.ts`): in a browser with [WebMCP](https://developer.chrome.com/docs/ai/webmcp) the page offers two tools. `search_events` finds events by day, words, category, area, time of day, start time, free and for children, from the same `/api/days`, and changes nothing on the page; `show_event` opens one event's card on its day, as its own address does. Elsewhere nothing is registered. Chrome 149 to 162 has WebMCP only on a page with an [origin trial](https://developer.chrome.com/origintrials/#/view_trial/4163014905550602241) token: the one in `web/index.html` is for `hvaskerder.dk` and its subdomains and ends on 30 March 2027. It is public, and is renewed under «My registrations» there, with the maintainer's Google account.
- Text from a source is only ever set as text, never as HTML.
- **Danish or English** (`web/i18n.ts`): the visitor's own choice, kept in `localStorage`, else the first of the browser's languages that is either, else English. «EN»/«DA», a round button at the map's top right, stores the other and loads the page again, so the map's names change too. What a source says stays in its own words, and «Meld fejl»'s issue stays in Danish, for the maintainer.

## The collector and the store

With `DATA_DIR` set the server collects into `DATA_DIR/events.sqlite` ([how it was decided](https://github.com/hoaj/cph-activities/issues/69)); the skills keep their own state in `DATA_DIR/state`.

- **When** (`src/collect/schedule.ts`): today and tomorrow at 3, 7, 10, 13, 16, 19 and 22 o'clock, the rest of the 14 days and the date after them at 3, counted from the calendar's date. What is due is read from the store, so a restart goes on where it stopped and a server that was off catches up. A date that failed is tried again at the next of the hours. Facebook is the exception (`src/collect/facebook.ts`): each page is read on its own for every date at once, again 16 hours after a reading that worked and 2 after one that did not, a visit stops at the first page that fails, and a day holds every page's last good events (3 days at most). Signed out, Facebook shows its sign-in page instead as often as the server's IP has asked lately, so fewer readings are what keeps it answering; while it does, the pages are read through `FACEBOOK_PROXY` instead (below; `proxied` and `proxyKb` in `source_done` say how much, and `cut` names the pages whose reading stopped before their last event). A walled page is routine, and the source counts as failing only once no page has read for a day.
- **How:** one date at a time per source, each source at its own pace. A source whose fetch throws (a store that cannot write) waits an hour. No limits on requests; they are counted in the log (`day_collected`, `pages_read`), without Billetto's Chrome start.
- **A fetch that succeeded** replaces its source's rows of that date, so an event gone from the source is gone. **One that failed** leaves them, with the age they have (`okAt`). One the source calls incomplete updates and adds rows but removes none, and leaves the age.
- **Event pages** (`src/collect/pages.ts`): each KultuNaut and brugbyen event in scope has its own page read once, when it is first seen, for price, point, address, text and days. Each Facebook event's page is read once too, for its text, end, price line and ticket link (which is «Læs mere»), at Facebook's own pace: after the pages' readings, one every 10 minutes, and an event whose page did not read is left for a day (Facebook answers an event that is gone with its sign-in page too). After a wall, on a page or an event's page, nothing of Facebook's is read from the server's own address for 2 hours, across a restart too; event pages never go through the proxy. Its end is used only for the start the page names, since a series' page may hold another date's times. A page that has been taken down, or cannot be read, is asked for again after a day; three in a row that cannot be read end the source's reading for an hour. Days that are due come before pages.
- **Organisers' pages** (`src/collect/homes.ts`, table `homes`): a source may list an event as going ahead after its organiser has cancelled it (#154), so each event in scope with an organiser's page (`home`, «Læs mere») has it read again before its day: today's and tomorrow's every 3 hours, the later days' once a day; a page that several rows link to is read once for them all, one page at a time, 500 ms apart, with a 20 s timeout, the server's own user agent, and its first 2 MB. Only a web page of a named host is read, and each redirect is checked the same way: not Facebook (read only at its own pace) and nothing on the server's own network. Only what is needed of a page is kept while the others are read: nothing of one without a cancel word.
  - **The prefilter:** a page goes on only when it is about the event (its title or main heading is the event's title, or its beginning: «Trine Therkelsen» of «Trine Therkelsen: Juleminder»; not a name inside it, as a venue's front page) and its own text or heading has a cancel word («aflyst», «aflyses», «annulleret», «cancelled», «canceled»). Its own text is none of its links (another event's card, a menu), nav or footer, or what follows «Relaterede events», «Det sker også», «Oplev også», «Anbefalet til dig» or «Anbefalinger»; a block that is no link stays (DR's other start of the day, marked «Aflyst»), and so does a link with a date or a time (another date's card), so the model sees that the page has several.
  - **The verdict: the model reports, the code decides.** The analysis' model (`LLM_*`, below) gets the event's title, date, start(s) (a brugbyen row's are all the times its page lists that day), end (with one start) and place, and the page's own text near each cancel word (3 lines each side) and each date or time (1 line), at most 6,000 characters; a link with a date or a time (another date's card) is one line, so its status is read with its date. It does not say yes or no. It lists the showings the page gives for the event (date and start), quotes the page's words that say something is cancelled, and says what they are of: the event as such («Eventet er aflyst»), a date or start the quote names, a relative day or a weekday («i aften», «på lørdag»), a part of the programme, terms or a condition, the past or a denial, another event, venue or city, or nothing. The code decides (`quotedYes`). The quote must be in the text sent (three lines in a row at most, whitespace aside), have a cancel word, and name no date or time but the showing's (its date, starts or end), in the plain formats («6. december», «13th December», «Dec. 13», «2026-12-06», «06-12-2026», «06.12.2026», «06.12.26», «6/12», «kl. 19», «19.30», «19:00»). Then the event as such counts only when the quote names no date or time and is more than one word (not a bare «Aflyst», which may be another card's), the row has at most one start, and the page has no other showing: no other date in the text, no other showing the model listed, and no other time on a line of the row's date (DR's «06. december 2026 KL. 19.00» on the page of the 14:00). A date counts only when the quote names the row's date and, on a day of several starts (the row's, or the model's on that date), each of the row's starts. A relative day, a part, a condition, the past, another event or nothing never counts. So «Koncerten den 13. december er aflyst» drops nothing on the 20th, and the 19:00's card drops neither the 14:00 nor KultuNaut's row of both. A wrongly dropped event is worse than a cancelled one shown, so the evaluation (below) is the gate before a change to the prompt or the check is merged.
  - **Once per question:** its key is a hash of what is sent (title, date, time, text), the model (`LLM_MODEL`) and `HOME_PROMPT_VERSION`, kept with the verdict per row and date, so a page read again is asked only when what is sent changes, and another source's row of the same showing not at all. A page that cannot be read keeps what was said before. A question that fails or answers another shape shows the event, so a yes of a page that has since changed is not kept, and is asked when the page is next read, up to three times a question until the server starts anew; three failures in a row leave the model alone for an hour. All of it only in the log (`homes_read`, `home_cancelled` with its quote, `home_ask_failed`), never an issue: the organisers' sites are not ours. Without `LLM_API_KEY` no page is read, and what was said before is forgotten when the server starts, so nothing is dropped: removing the key undoes a wrong verdict.
  - **What is sent:** to the organisers, the request for the page; to the LLM endpoint, the text above, as the analysis sends the events' own texts. Organisers' pages are public.
  - **How good it is:** `bun server/scripts/eval-cancelled.ts [DATA_DIR]` asks the model of every page of the store's coming days that passes the prefilter, read live, and of the fixed cases in `tests/collect/homes` (#154's page, also as before the day and with KultuNaut's row of both starts; the four true cancellations; the store's two pages that cancel nothing; and the reviews' pages that a rule of words got wrong, each with the showing that goes ahead and, where the page says which one is cancelled, that one), each with what it should say. Its summary counts the wrong drops (expected no, counted yes) and the missed cancellations; it exits non-zero on a wrong drop, a question that failed, or when no model was asked. Run it with the service's variables, from the repo's root in a directory linked to the service (`railway run bun server/scripts/eval-cancelled.ts`), before merging a change to the prompt or the check.
- **Kept but not served:** rows out of scope, categories, audience, age limit, and the whole text (`extra.text`, `page.text`). Past dates are dropped, once their day is archived (below).
- **The archive** (`src/archive.ts`, table `archive`): before the prune drops a date, the day's events are kept for good as the website showed them (`Event`, with its rows and their pages), each with its place and its analysis, or null when it had none. A day archived again replaces what it had, and a failure to archive prunes nothing. Not served, but to the weekly judge (`GET /api/archive/<day>`, [`judge`](judge/README.md)); `store.archived(day)` reads a day.
- **KultuNaut's text** on the website is the list's excerpt, and the page's only when the list has none.

## Places

`placedDay(store, day)` is a day as the website shows it: its events, its places, and each event's place ([how it was decided](https://github.com/hoaj/cph-activities/issues/88)). Its `Event`s have `rows`, which must not leave the server.

- **An answer** has the street and the number asked for; a venue's name before the street ("Restaurant Allegade 10") is let go of only when the postcode is given and the same.
- **A house** (`src/places/query.ts`) is a street and a number, however the address is written, else a venue's name up to its first comma. Rooms and floors are no part of it, and text that has a number but is no street ("Sal 2", "Shared 24 hours before") is none.
- **A row's point** is its source's own, else the hand-made table's (`data/places.json`), else what the store has for its house.
- **The store's points** are found by the collector when no source is at work, one house at a time and kept for good: another row's own point at the same house (the one the others are closest to; a name only when its points are within 150 m), else Nominatim, else Photon. Asked with an address, an answer must have the street and the number, and no other letter or postcode; asked with a name, it must be the same or say more after it; both must be in the two municipalities. One nobody knows is logged (`place_missed`) and never asked for again, but takes a point a source gives later. A house that cannot be asked for is passed over until the next time; three in a row wait an hour. At most 4 requests a minute to Nominatim, whatever starts them.
- **What is sent** is a street, a number and a town, or a venue's name; never Billetto's or KultuNaut's text, which is the organisers' own and may hold a private address or a person's name, and no name that looks like a person's or has a phone number.
- **To place a missed or wrong one:** add its key (in the log) to `data/places.json`, with a point you have looked up on a map, and a `source` when the name is another house's too.
- **A place of a day** (`placesOf`) is what shares an address, or a name within 300 m. Its area is the one its point is in, or the nearest within 100 m; with an address and no point, a postcode's that is one area (2000 and 18xx–19xx, 2150, 2500, 2700, 2720). Its id is one day's: another day's rows may say more of the same house.
- The answers' use asks for the credit `© OpenStreetMap`, which the map shows anyway (below).

## The analysis

An LLM reads each event once ([#144](https://github.com/hoaj/cph-activities/issues/144)): one category of 11 (`koncert`, `klub`, `scene`, `udstilling`, `film`, `foredrag`, `marked`, `mad`, `workshop`, `sport`, `andet`), whether it is for children and from and to what age (in whole years: «3-9 mdr.» is 0 to 0), adults only, free and the lowest price, its language (`da`, `en`, `none`), outdoors, whether it belongs on the website, and when it begins, when its text says so.

- **Once per input** (`src/analyse`): what the model reads is the title, the event's own place (not the house's name of the day, which follows the other events there), the price's text, the sources' categories, audience and age, and the longest text, without date or time. Its key is a hash of that and `PROMPT_VERSION`, so a series is asked once, a changed text again, and raising `PROMPT_VERSION` asks everything again; another model alone does not. Until an event is asked again, the answer under the `PROMPT_VERSION` before is served, so the page keeps its categories meanwhile. The answers are in `analyses` in `events.sqlite`, kept when dates are pruned.
- **When:** a step of the collector, after `places`: when no source is at work and the store has changed since nothing was left. Four questions at once. Three failures in a row end the looking (`analyse_stopped`) and leave the endpoint alone for an hour; an answer that is not the shape asked for is a failure, asked again the next time, up to three times an event (`gaveUp` in `analyse_failed`) until the server starts anew. A prune that removes nothing is no change, so a store at rest is not looked over every minute.
- **The model:** `deepseek-ai/DeepSeek-V4-Flash` on DeepInfra, by default (`LLM_*` below). About 800 tokens and 1–3 s an event. Without `LLM_API_KEY` the step is off. The same model reads organisers' pages for a cancellation (above).
- **The start from the text** ([#187](https://github.com/hoaj/cph-activities/issues/187)): an event that no source gives a time has the time its text says it begins (the music's over the doors'), before 05:00 the next date's. Its id stays the one without a time, so a link to it stays the same. It comes after the merge, so such an event joins no other on it.
- **Served:** each event of a day has `analysis`: `category`, `forKids`, `minAge`, `maxAge` (null in an answer from before it was asked for), `adultsOnly`, `free`, `language`; null until it has been asked. `lowestPrice`, `outdoor`, `belongs` and `reason` are kept, not served.
- **«Hører til»** is not used yet: what the model says does not belong is logged (`not_belonging`, with its reason) and listed by `bun server/scripts/not-belonging.ts <DATA_DIR>`, to be looked over before such events are left out.

## After a fix

A reported event that was wrong (`event-report` issues, from «Meld fejl») is fixed for its kind, not only for itself: a test of the reported case, a rule for every row of that shape in every source, and a look over all collected days for others like it. For places: `bun server/scripts/no-pin.ts <DATA_DIR>` lists the 14 days' events that have no pin, by source. A house nobody knew is never asked for again: after a change to how houses are read or answers are taken, `DELETE FROM places WHERE by = 'none'` in `events.sqlite` lets them be asked once more.

## fetchDay

```ts
import { fetchDay } from "./src/collect/fetch-day";

const r = await fetchDay("kultunaut", "2026-11-28", { deps: { stateRoot: "/data" } });
// r = { source, date, ok, items: Item[], errors: SourceError[], warnings: SourceError[], rawCount, calls }
```

- Sources: kulturkbh, billetto, kultunaut, brugbyen, teaterbilletter, kglteater, absalon, visitorservice (Christmas markets), culturebox and hangaren (club nights), vega (concerts), icc (improv comedy shows of ICC – Improv Comedy Copenhagen), parken (matches and stadium concerts at Parken), rort (Rört's community evenings, sauna rituals, workshops and family classes; its retreats abroad are left out), thepond (queer community events at The Pond, Nørrebro), salsaacademy (salsa socials, matinées and workshops at Copenhagen Salsa Academy), jernbanecafeen (live music and pub quizzes at Jernbanecaféen), pylonen (parties, concerts, markets and get-togethers at Pylonen, the cultural free zone under Langebro), rallys (the monthly pub quiz, tap takeovers and other events of Rallys, the café and craft beer bar in Sydhavnen; read from Chrome, since its host's firewall refuses plain requests), loppemarkeder (flea and Christmas markets), migogkbh (MigogKBH's events calendar; an event it places only in a district is left out, since the map could not place it), and facebook (the upcoming events of the Facebook pages in `data/facebook-pages.json`, chosen by hand; read from Chrome, so the collector hands it no fetch). The skill scrolls each page's events tab in Chrome, signed out, so the tab asks for the rest of its upcoming events, 8 at a time, past the 8 its page holds; when a reading stops before a page's last event, the days past the last one read are not counted as old for it).
- Each skill is imported from `skills/<skill>/cli/src/{main,site,registry}.ts` and called as `run(argv, { site, operations, commands, deps })` with fixed broad arguments. Nothing in a skill changes. The skills keep their own `node_modules`; run `bun install` in each `skills/*/cli`.
- `deps.env` is per call, with `SITE_CLI_HOME=<stateRoot>/<source>` (default `<tmp>/cph-state/<source>`). `deps.fetch` replaces the skill's network fetch. Billetto reads `SITE_CLI_CHROME` from `process.env`, not `deps.env`.
- It never throws for a source. A failing call becomes an entry in `errors` with the envelope's `kind` (never `instanceof`: each skill has its own runtime copy): `drift` (exit 3, with `fingerprint`), `network` (5), `input` (2: a missing Chrome, not Drift), `session` (4), `bug` (1) and `timeout` (the call took longer than `opts.timeoutMs`, default 120 s). Calls that did succeed still return their items.
- brugbyen filters on the site by audience: `opts.audience` makes one call for one group (børn, unge, voksne); without it all three are asked and merged. kultunaut reads the whole day (`--all`, 20 to 50 requests), without what lasts three days or more; one that does not go on to its end is not `complete`.
- absalon's day also asks the understory skill for the times of Absalon's company that date (`EXTRA_SKILL`). An occurrence is sold out (`onSale: false`) when the times of its `experienceIds` at its start, or that date's only one, have no seat left. A failing Understory call is a `warning`, not an error: the day keeps its rows, without sold-out, and the collector reports it as the subject `understory`.
- teaterbilletter never says a show is sold out; its ticket systems do (#230). Its day also asks the billetten skill for Billetten's calendar (one call a month) and, when shows that date have a `bookingUrl` at `billet.folketeatret.dk/da/buyingflow/tickets/<id>/`, the folketeatret skill for those productions' booking pages (one call, one page a production, after the show list). A show is sold out (`onSale: false`) when Billetten's show of its `eventNo` at its date and start, or that date's only one when the show is its `eventNo`'s only one that date (the two can give different times), is sold out, or when its Folketeatret production's show at its date and start is. Each failing call is a `warning`, and the collector reports each skill as a subject of its own, `billetten` and `folketeatret`. A visit that did not ask a skill (no Folketeatret show on its dates) does not count it as working, so its open issue stays open.
- `runSkill(source, argv, deps)` runs one other command of a skill, such as an event's page.

## toEvents

`toEvents(rows, day)` makes the events of one day (05:00 to 05:00) from the rows of any sources; hand in the next date's rows too. The rules are in [What is an event in the API?](https://github.com/hoaj/cph-activities/issues/70).

- Out of scope is KultuNaut's own genres for training, courses, church services and cinema, and class words in its titles, and in every source a training that says so in its title or text ("træning", "træner", "prøvetime"; not "hver onsdag", which morning songs and open mics say too) (`scope.ts`). An event stays if any of its rows is in scope, and goes if a source lists it only as cancelled: its own flag (`extra.cancelled`), a mark in its title («AFLYST:», «(Cancelled)», `text.ts`), or its organiser's page (`row.homeCancelled`, below).
- A row becomes one showing per start (`showings.ts`). A brugbyen row showing another date than the one it was found on gives none, unless `row.page.days` lists that date; one whose page lists several times that date gives one per time.
- Showings are joined around a lead (`merge.ts`): title (the same with or without spaces between its words: «Julefreds Koncert» is «Julefredskoncert», #187), start within 30 minutes, place (venue names, or points within 300 m). `row.page` (what an event's own page adds), and `row.point` where the source gives none, come from the store; without them rows are joined on venue names alone, or on identical titles when one has no place.
- Billetto gives nearly every event a point (not its placeholder) and the whole text. A series is on the days it lists, though its time may be another date's (`extra.timeMayDiffer`, which the merge takes as it is); its end is known only for its last day. One with only a period is ongoing once it has begun.
- A text the source cut off ends with "..." after its last whole word.

## Issues

What fails twice in a row gets a GitHub issue labelled `collector`, titled `collector: <subject>: <kind>` (a Drift's Fingerprint after `drift: `), with shapes only: the subject, the kind, the Fingerprint, the skill version, the time. A subject is a source's days (`kultunaut`, a visit counts once, however many dates failed), its event pages (`kultunaut pages`), or a step: `places`, `prune`, `analyse`. The kind is the envelope's (`drift`, `network`, `input`, `session`, `bug`, `timeout`), `crash` for a visit that threw, `failed` for a step. While it is open, at most one comment a day is added; when the subject works again, the collector closes it with a comment. Nothing is filed for a Drift whose bare Fingerprint is an open issue: that one is the daily drift check's or a user's.

The server files them with the maintainer's own token, and GitHub tells nobody about their own actions: `.github/workflows/collector-issues.yml` assigns each new one to the maintainer, which GitHub does tell them.

From outside, the drift check's website job asks the website for today's day every hour. When it does not answer, or its newest data is 6 hours old or more, it opens `website: down or not collecting` (label `website`) assigned to the maintainer, and closes it when the website is fine again.

That issue, and a `collector` issue of kind `bug`, `crash`, `timeout`, `input` or `failed`, starts the [crash fixer](crash-fixer/README.md): a routine that restarts a stuck server or merges a fix to `server/`, and says on the issue what it did.

## The map data

**Areas.** `data/areas.geojson` (for placing events) and `data/areas-simple.geojson` (simplified at 10 m, for the browser): Copenhagen's ten districts, Nordhavn (the municipality's quarter of that name, cut out of Østerbro: postcode 2150) and Frederiksberg in WGS84, in the order of their first postcodes, which the page lists them by. Each has `id` (the municipality's `bydel_nr` as text, `nordhavn` or `frederiksberg`), `name`, `postcode` and `frame` (`[west, south, east, north]` of its largest part: Indre By has three sea forts). Remake them with `bun server/scripts/make-areas.ts`.

**Stations.** `data/stations.geojson`: the S-train and Metro stations in the tiles' box, from OpenStreetMap, drawn over the map as a small ringed S (red), M (grey), or both, quieter than the events' pins. `data/transit-lines.geojson`: their tracks, from the S-train's and the Metro's routes in OpenStreetMap, simplified at 5 m and drawn thin under the map's labels. The tiles have too few stations, and none say S-train or Metro. An S-train station is OSM's `station=light_rail` with a Banedanmark code (`railway:ref`), which leaves out Hovedstadens Letbane; a Metro station is `station=subway`. To remake both: `bun server/scripts/make-stations.ts`.

**Tiles, fonts and sprites** are not in git, since installing the plugin clones this repo. They are `map.tar.gz` on a release tagged `map-data-<date>`, pinned by tag and SHA-256 in `data/map.json`; `bun server/scripts/get-map.ts` (which the Dockerfile runs) fetches them into `server/map/`:

| Path | What |
|---|---|
| `copenhagen.pmtiles` | A Protomaps extract, zoom 0–15, from 12.42 to 12.77 and 55.58 to 55.75. Outside it there is nothing to draw, so the page sets `maxBounds`. |
| `fonts/<font>/<range>.pbf` | The four Noto Sans fonts `@protomaps/basemaps` asks for. |
| `sprites/<flavor>[@2x].{json,png}` | The sprites of the flavors `light`, `grayscale` and `white`. |
| `LICENSES.txt` | Where they come from. |

To refresh them: `bun server/scripts/make-map.ts <build>`, upload with the command it prints (the release must not become the repo's Latest), then commit `data/map.json`. Never change or delete a published one, since an older commit's image needs it: to pack the same build again, give the script a new tag.

**The page must show**, on the map (MapLibre adds none of it by itself from a PMTiles source):

- `© OpenStreetMap`, linked to https://www.openstreetmap.org/copyright (the tiles, ODbL)
- `Bydele: Københavns Kommune (CC BY)`. `Kommunegrænse: Klimadatastyrelsen, DAGI (CC BY 4.0)`.
- only with the `light` flavor and only if the page can be zoomed out past 7 (the style fades landcover out there): the credit on https://esa-worldcover.org/en/data-access

## Environment

| Variable | Meaning |
|---|---|
| `PORT` | Port to listen on. Default 8080 (Railway sets it). |
| `TRUST_PROXY` | Default on: the client address in the log is the last entry of `X-Forwarded-For` (what Railway's proxy appends). Set `0` to use the socket address. |
| `SITE_CLI_CHROME` | Path to Chrome for the Billetto skill. The image sets `/opt/google/chrome/chrome`. |
| `DATA_DIR` | The collector's folder, on the volume. Unset: nothing is collected. |
| `GITHUB_TOKEN` | Secret. A fine-grained personal access token for the repository `hoaj/cph-activities` only, with the single permission **Issues: read and write** (and nothing else). It files Drift issues (`filerFromEnv`). Without it the issue is logged instead (`drift_issue_would_file`). |
| `GITHUB_REPO` | The repository for those issues. Default `hoaj/cph-activities`. |
| `LLM_API_KEY` | Secret. A DeepInfra API key (or one for `LLM_BASE_URL`). It turns the analysis, and the reading of organisers' pages, on. |
| `LLM_BASE_URL`, `LLM_MODEL` | An OpenAI-compatible chat endpoint and model. Defaults `https://api.deepinfra.com/v1/openai` and `deepseek-ai/DeepSeek-V4-Flash`. |
| `MAPBOX_TOKEN` | A public Mapbox token (`pk.…`), best limited to `https://kbh.hvaskerder.dk/*` in Mapbox's account. It is put in the page, which then uses Mapbox's map, and the page's Content-Security-Policy lets it read from Mapbox. Unset, or refused by Mapbox (401, 402, 403, 429), the page uses our own map. Mapbox charges past 50,000 map loads a month. |
| `FACEBOOK_PROXY` | Secret. A proxy, `http://user:password@host:port`, that Facebook's pages are read through while Facebook shows the server's own address its sign-in page. The same Webshare residential proxy as [boligher](https://github.com/hoaj/boligher/blob/main/server/CADENCE.md)'s, whose plan's 5 GB a month the two share. A name of its own, since `SITE_CLI_PROXY` would send Billetto's Chrome through it too. Unset: a walled page waits. |
| `ARCHIVE_TOKEN` | A long random secret: the weekly judge reads `/api/archive/<day>` with it. Unset: that route is a 404. |

## Search engines and AI answers

The page is built in the browser, so a crawler that runs no script sees no events in it. `src/seo.ts` makes five pages on the server from the same days, in Danish at their path and in English at `?lang=en`, each canonical to itself with hreflang da/en/x-default (the pattern of boligher.dk). Each lists its events, linked to their own address on the map, with schema.org `Event` data (only events with a start and a place: Google requires both), and answers a few questions from the same numbers ("Hvad sker der i København i dag?", free, for children) as `FAQPage`. `index.html` has the front page's canonical, social card and schema.org `WebSite` (the name Google shows for the site), and at the list's foot, folded behind «Vis som liste», a text and links to the five pages, there without any script; every page names `https://kbh.hvaskerder.dk`, the site's only public address: hvornu.dk and cphtoday.dk, its old names, redirect there (Cloudflare rules), and the Railway address is for the hourly check and the MCP server.

## The logo

`public/icon.svg` is the source; `icon-512.png`, `icon-192.png` and `favicon.ico` (an ICO holding a 64x64 PNG) are generated from it. After changing the SVG, run `bun server/scripts/make-icons.ts` (headless Google Chrome; `SITE_CLI_CHROME` overrides the path) and commit the three files. Then change the `?v=` on every link to them (`web/index.html`, `src/seo.ts`): Cloudflare and browsers keep the old files for a day under the same address.

## Run and test

```sh
cd server && bun install
bun scripts/get-map.ts   # the map data, into map/
bun start
bun test            # in server/, or `bun test server` from the repo root
bun run typecheck
```

## Run in Docker

The build context is the repo root, because the image copies `server/` and `skills/`. Google Chrome ships for amd64 only, so on an Apple-silicon Mac add `--platform linux/amd64`.

```sh
docker build --platform linux/amd64 -f server/Dockerfile -t cph-server .
docker run --rm -p 8080:8080 cph-server
curl localhost:8080/healthz
```

The image is `oven/bun:1.4.3-debian` plus `google-chrome-stable` and `fonts-noto-core`, runs as the image's non-root `bun` user and starts `bun server/src/index.ts` on `$PORT`. Each of `server/` and `skills/*/cli` gets its own production `node_modules`.

## Railway

One service from this folder's Dockerfile, with the repo root as build context: `RAILWAY_DOCKERFILE_PATH=/server/Dockerfile`, root directory unset, health check `/healthz`, one replica. Connected to GitHub: every merge to `main` deploys it.
