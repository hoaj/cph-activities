---
name: add-site
description: Use when adding a website as a new source of hvaskerder, so its events reach the map at https://kbh.hvaskerder.dk through a CLI skill, the website's collection and CI. Not for a new Task, Drift or a bug in an existing skill (site-cli-creator's add-task and fix modes).
---

# Add a site

A new source is two halves in one PR: a CLI skill made with the `site-cli-creator` skill, and the website's collection in `server/` that runs that skill's command for each day. CI, the release and the daily drift check pick the skill up by themselves; Railway deploys `main` on every merge. [Vega's PR](https://github.com/hoaj/hvaskerder/pull/131) is a worked example of the skill's half; the website's half is one file since then (step 5).

## 1. A CLI the repo already has

One CLI reads one website for every city, so a new one is the last resort. Look in this order, and stop at the first that fits:

1. **The website itself:** `git grep -il '<domain>' -- 'skills/*/SKILL.md'`. For another city, ask it: `<skill> event list --city <city>`. Without `--city`, or without that city, but the website covers it: add it there ([Cities](../../../server/README.md#cities)).
2. **The platform behind it.** Many venues' calendars are a page of a platform. Look at the page's requests, its booking links and its ticket shop:

   | The calendar or booking is | CLI | What the venue takes |
   |---|---|---|
   | YOGO (`<name>.yogo.dk`) | yogo | a studio in its list |
   | Understory | understory | the company's id |
   | Luma (`lu.ma`, `luma.com`) | luma | a calendar in its list |
   | Billetto | billetto | nothing: it is found already |
   | a Facebook page | facebook | a line in the city's `facebook-pages.json` |
   | Instagram posts | instagram | an account in its list |

3. **A website the city already reads that lists the venue** (KultuNaut, Billetto …): step 2 counts it.

A CLI for one that fits none of these can still start from a skill with the same kind of calendar: `git grep -l 'tribe/events' -- 'skills/*/cli/src/operations'` finds those that read The Events Calendar (WordPress), for instance.

Done when you can say which of them you looked at and why none fits, or one fits: then its numbers for the city are step 2's, and once the user has said yes to them, go on at step 5.

## 2. Coverage

Before building anything, check what the site would add that the other sources do not already bring. The map holds only the next 14 days (`server/src/collect/schedule.ts`), so count by those, not by a season:

- **The site's events.** Its Copenhagen events in the next 14 days, and when the next ones come after that (a site can be empty for months).
- **Which the map already has.** Look up each of those events on its live day, by title and by venue; the last column names the sources that already bring it:

```sh
curl -s https://kbh.hvaskerder.dk/api/days/<YYYY-MM-DD> | jq -r '(.places | map({key: .id, value: .name}) | from_entries) as $p | .events[] | [.start, .title, $p[.placeId // ""], ([.links[].source] | join(","))] | @tsv' | grep -i '<title or venue>'
```

Tell the user both numbers per site, with the events that are missing and the sources that bring the rest. When the map already has most of them, or the site is empty for weeks, say so plainly and ask whether to build it.

Done when the user has seen the numbers and asked for the source.

## 3. Generator

Run the `site-cli-creator` skill at the version in `generated.json` (`generatedWith`). An older installed version gives older tools and guidance: update the plugin first (`claude plugin marketplace update hoaj && claude plugin update site-cli-creator@hoaj`). A newer one runs its `upgrade` mode on this repo first, as its own PR, so the Starter code matches.

Read the generator's open issues before you build: a problem you meet may already have a workaround there.

```sh
gh issue list --repo hoaj/site-cli-creator --state open
```

Done when the generator's version equals `generatedWith`.

## 4. The CLI skill

Follow the generator's `add-skill` mode in a worktree on `add-skill/<skill>`. For a public calendar the answers are usually: `--auth none` and daily check on. For `never`, a calendar read with GET takes every POST/PUT/PATCH/DELETE on the site (hangaren, vega); one read with a POST search or GraphQL lists only the write paths (billetto), or `regen` refuses its own read.

Shape the one Task for the website: `event list` with `--from`, `--to`, `--limit` and `--include-cancelled`, returning `{ events: [...], complete }`. Each row: `id`, `title`, `date` (YYYY-MM-DD, Copenhagen), `time` and `endTime` (HH:MM or null), `venue`, `address`, `point` when the site gives one, `area: "kbh"`, `priceDKK` (or `priceMinDKK` and `priceMaxDKK`), `priceText`, `free`, `ageFrom` when it states one, `soldOut`/`cancelled`, `url`, `ticketUrl`, `description`.

**A website that covers more than one city** gets the flag `--city` from the start ([Cities](../../../server/README.md#cities)): `city: z.enum(CITY_IDS).default("kbh").describe(CITY_HELP)` from `skills/cities.ts`, or `z.enum(citiesOf(TABLE))` when it has only some of the cities. What the website calls each city is a table in the skill, `inCity` says whether a postcode is the city's, and each row's `area` is the city. Always `--city`, never another word for it. A website of one city's own needs none of this.

The website trusts `complete: true` to **delete** the stored rows that are missing, so `complete` is false whenever rows may be missing:

- the period takes in today, and the site drops an event once it has started (Vega's `direction=future` does);
- paging stopped before the last page, or a row or date could not be read;
- more rows than `--limit`.

Give each showing its own `id` (two starts on one day are two rows), and read clock times in `Europe/Copenhagen`, as the site's own pages show them.

Done when `check --writes` is `ok: true`, the skill's own tests cover the rows, `complete` and paging, and `bun src/main.ts event list --from <a day with events>` matches the site.

## 5. The website's collection

A source is one file, `server/src/collect/sources/<source>.ts`, named as its skill, and one import and one line in `ALL` in the city's list, `server/cities/kbh/sources.ts`. The file holds all the website knows of the source. For rows shaped as in step 4 it is this short:

```ts
/**
 * A concert or a jam at Mojo Blues Bar, from its own calendar. (Say here what is collected, and what is left out.)
 */
import type { SourceDef } from "./source";

const source: SourceDef = {
  name: "Mojo Blues Bar", // on the map
  venue: "Mojo Blues Bar", // when a row names none; leave it out when the events are at many places
  row: () => ({ categories: ["Koncert"] }),
};
export default source;
```

- **`row`** gives only what differs from the standard item (`standard` in `source.ts`, which reads the fields of step 4): nearly always `categories`, often `audience`, and `indoor` when it is not simply indoors. A field you do not name keeps its standard value. `extra` is replaced whole: a `row` that sets it must repeat the description, `onSale` and `cancelled` (see `culturebox.ts`), or a cancelled event stays on the map.
- **`keep`** says which rows count, when some are to be left out (`polomaps.ts`).
- **`items`** replaces `row` only when a row is not one event of the standard shape (several rows joined, say). It must keep only the asked date's events, since the collector asks once for all of a visit's dates (`tests/collect/visit.test.ts`); else set `perDate: true`.
- **`command`** only when it is not `event list --from D --to D --limit 300 --include-cancelled`.
- **How it is asked:** `crawlDelayMs` when its robots.txt has a Crawl-delay, `throughProxy` when the site refuses the server's address, `fromChrome` when the skill has `transport: "browser"`.
- **The line in `ALL`** decides who leads an event that several sources have: a venue's own programme goes with the venues, above the ticket sellers and the calendars.

Besides those two files:

| File | What |
|---|---|
| `server/tests/collect/<source>.test.ts` | `itemsOf("<source>", …)` for what `row` decides, and `fetchDay` running the real command against a fake answer (`mojo.test.ts` is an example) |
| `server/cities/<city>/places.json` | only when the site gives no coordinates: the venue's point, keyed `a:<street> <number>` in lower case (coordinates from Nominatim) |
| `skills/hvaskerder/SKILL.md` | the guide's description, a "By mood" line and a sources-table row, so the agent routes requests to it (`tests/guide-skill.test.ts` checks only that a command is named) |

The website hides an event whose rows are all cancelled: one missing from the map can be right. Look up its row before you call it a bug.

Done when `cd server && bun test tests/collect && bun run typecheck` pass and a live run gives the site's events:

```sh
cd server && bun -e 'import { fetchDay } from "./src/collect/fetch-day"; const r = await fetchDay("<source>", "<YYYY-MM-DD>", {}); console.log(r.ok, r.complete, r.items.map((i) => [i.title, i.time, i.venue]))'
```

## 6. PR, merge and the live map

1. Install like CI (`bun install` in `.`, `server` and every `skills/*/cli`), then `SITE_CLI_SKIP_BROWSER=1 bun test tests/version-sync.test.ts tests/guide-skill.test.ts tests/drift-check.test.ts`. Do not bump the version, whatever the generator says: the daily release does. The full suite runs in CI.
2. Commit, push, `gh pr create --title "add-skill: <skill>"`, then review and merge as the generator's `reference/merge.md` says.
3. Wait for the Railway deployment. The skill's binary comes with the next daily release (at once: `gh workflow run release.yml`). A new source is due at once, so the collector fetches it within minutes.

Done when the live day lists the source:

```sh
curl -s https://kbh.hvaskerder.dk/api/days/<YYYY-MM-DD> | jq '[.events[] | select(any(.links[]; .source == "<source>")) | .title]'
```

## 7. Feedback to the generator

Whatever you had to work around in `site-cli-creator` (a tool that failed, guidance that misled, Starter code you had to change, a step done by hand that a tool could do) goes back to it with the `site-cli-creator-feedback` skill, so the next site does not meet it again. It asks the user before it files anything. A problem of this repo or of one site is not for the generator.

When subagents build the skills, ask each of them to report generator problems apart from the site's own. Gather them, and file one issue per problem: the same workaround in several reports is the clearest sign of one.

Done when every workaround is filed, added to an open issue or declined by the user, or there were none and you have said so.
