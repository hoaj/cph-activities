---
name: mato
description: Use when the user asks what is on in Copenhagen that venues and organisers announce on Instagram (bar and club nights, saunagus and wellness, workshops, food and drink evenings, film, sport, markets), or what MATO (ma.to) lists on a day, a weekend or in a period. Reads MATO's Copenhagen listing; every row links to the event's Instagram post (or the account), never to ma.to. Read only.
---
<!-- version: 0.74.5 -->

# mato

- `bin/mato` (`bin/mato.exe` on Windows) in this skill's folder is a CLI for https://ma.to; below, `mato` means that path. Every command prints exactly one JSON document on stdout; progress goes to stderr.
- Write commands (marked in the table) print a dry run without `--confirm`. Show the user the dry run and get an explicit yes before rerunning with `--confirm`.
- A Task that spans several logins or sites is never one command: chain commands from each CLI skill.
- Session, network and input failures are handled here. Only Drift, bugs (a bot block that keeps happening is one), and missing Tasks go to the `hvaskerder-feedback` skill.

## Commands

<!-- commands:start -->
| Command | Flags | Does |
|---|---|---|
| `mato event list` | `[--from <from>]` first date an event is on, YYYY-MM-DD (default: today)<br>`[--to <to>]` last date an event is on, YYYY-MM-DD (default: the same as --from)<br>`[--city <kbh>]` the city, by its word in <city>.hvaskerder.dk (default kbh: Københavns and Frederiksberg Kommune)<br>`[--query <query>]` words that must all be in the title, the venue or the text (any case, accents ignored)<br>`[--include-cancelled]` also events whose title says they are cancelled<br>`[--limit <n>]` most events to return (default 40) | What MATO (ma.to) lists in Copenhagen on a day or period, soonest first: events it collects from venues' and organisers' Instagram posts (bars, clubs, saunas, workshops, food, film, sport), each with start, venue, price and a link to its Instagram post; only those in Københavns and Frederiksberg Kommune |
<!-- commands:end -->

Built-ins: `help` (commands, flags, exit codes as JSON; `<command> --help` prints one command's flags), `check [--op <name>] [--writes]`, `doctor`, `version`, and `login` when the site needs one. Global flags: `--account <id>`, `--confirm`.

Run the command the user's question needs. There is no setup step; recover only on failure.

## Reading the rows

Source: **MATO** (https://ma.to), which collects events in Copenhagen from the Instagram posts of venues and organisers. The list comes from MATO, but each row's link goes to Instagram: `url` is the event's own post (`https://www.instagram.com/p/<post>/`), or the account's profile when MATO names no post. Name MATO as where the list comes from, and give the row's `url`. No `url` or `ticketUrl` is ever on ma.to.

- **What a run reads:** one page of MATO's listing per day, which shows up to 18 events. A day with more is read again by groups of MATO's categories. MATO lists a club night that starts after midnight on the day before only, so the parties and concerts of the day before `--from` are read too; the row has the date it starts on. A run asks for at most 50 pages, and for none after 80 seconds: ask for the days you need, not a month.
- **Only Københavns and Frederiksberg Kommune:** an event whose address has another postcode, or whose address or venue names a town outside, is left out. Most rows have no `address`, only the `venue`'s name, and MATO's Copenhagen takes in some places outside: check where a venue you do not know is. Events for members only are left out.
- **Each event is a row**, with MATO's own id: four films in one cinema's post are four rows with the same `url`. An event MATO has from two posts is one row, the one with the start.
- `time` is null when MATO only guessed the start from the post; `endTime` likewise. Times are Copenhagen's clock.
- **Prices:** `priceText` is MATO's (`Free`, or an amount, written `75 kr.`), and `priceDKK` the amount. Most rows have none: MATO did not find one in the post, so `free` is null, never say it is free.
- `ticketUrl` is the event's own ticket link when MATO found one, which it has for few events: where it is null, point to the Instagram post.
- `categories` are MATO's own (`Party`, `Live Music`, `Food and Drinks`, `Wellness`, `Kids` …). `description` is MATO's summary of the post, which may lag behind the post itself: check the post before you go.
- `soldOut` and `cancelled` are true only when the title says so. Cancelled events are left out unless you pass `--include-cancelled`.
- `--query` searches the title, the venue and the summary.
- `complete: false` means something may be missing: a day had more events than the run could read (in no category, more than 18 in one category, or past the run's pages or time), the night before had more parties and concerts than its page shows, `unreadable` counts events with no title, start or Instagram link (say so instead of "no more"), the `--limit` cut the list, or the period takes in today or earlier.

## When it fails

A failure is `{"error": {"kind", "message", "next", ...}}` with a fixed exit code. Do what `next` says:

| Exit / case | kind | Do |
|---|---|---|
| `bin/mato` missing | | Run `bash <this skill's folder>/install.sh` once (Git Bash on Windows), then retry |
| 1 | bug | Tell the user and offer to file it with `hvaskerder-feedback`, passing the envelope. File only on a yes |
| 2 | input | Fix the flags (see `mato help`) |
| 2, error lists accounts | input | Ask the user which account, then pass `--account <id>` on this and later calls |
| 3 | drift | Stop. Offer to file it with `hvaskerder-feedback`, passing the envelope. File only on a yes |
| 4 | session | Run `mato login`; the user signs in in the Chrome window; rerun the command (only skills with `login` exit 4) |
| 5 | network | Tell the user the site isn't responding, and stop |
| 5, error has `blocked` | network | Tell the user the site refused the request as automated traffic, and stop; do not retry to find out. Ask the user whether it happens every time; if so, offer a bug report with `hvaskerder-feedback` (the site blocks the CLI). File only on a yes |
| 5, `blocked` is `sign-in-wall` | network | Tell the user the site showed its sign-in page instead, as it does to busy signed-out visitors, and stop; do not retry now or work around it. Try again in a few hours; offer a bug report only if it still happens after a day |
| The CLI can't do what the user asked | | Offer a feature request with `hvaskerder-feedback` |
| The user asks whether it works, or a failure looks odd | | Run `mato check` and report what it prints |

On Drift the site has changed away from what the CLI understands. Stop the task there. Answer only from what the CLI returns: never work around Drift with `curl`, raw API calls or the browser, because that answer would rest on a response nobody has checked.

## When NOT to use

- Signing up, liking or following on MATO, or buying tickets: never. Give the user the `url` (the Instagram post) or the `ticketUrl`.
- A venue's own programme when the venue has its own source (`vega event list`, `rust event list`, `smk event list` …): MATO picks from Instagram and may miss or lag behind it.
- Other cities: `--city` takes only Copenhagen, the one Danish city MATO has.
- Anything the Commands table does not list: offer a feature request instead of improvising, except what the lines at the end of this list name, which the user always does on the site.
- Bulk scraping or automated polling of the site.
<!-- never:start -->
- Signing up, liking, following or sending anything to MATO is the user's own, on the site. The CLI never sends `POST /*`; the user does it on the site.
- Signing up, liking, following or sending anything to MATO is the user's own, on the site. The CLI never sends `PUT /*`; the user does it on the site.
- Signing up, liking, following or sending anything to MATO is the user's own, on the site. The CLI never sends `PATCH /*`; the user does it on the site.
- Signing up, liking, following or sending anything to MATO is the user's own, on the site. The CLI never sends `DELETE /*`; the user does it on the site.
<!-- never:end -->
