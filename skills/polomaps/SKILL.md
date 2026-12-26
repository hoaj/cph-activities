---
name: polomaps
description: Use when the user asks what is on in Copenhagen that restaurants, bars, small venues and cinemas announce on Instagram (dinners, tastings, concerts, quiz nights, workshops), or what Polomaps (polomaps.com) lists on a day, a weekend or in a period. Reads Polomaps' Copenhagen events; every row links to the event's Instagram post (or the account), never to polomaps.com. Read only.
---
<!-- version: 0.74.5 -->

# polomaps

- `bin/polomaps` (`bin/polomaps.exe` on Windows) in this skill's folder is a CLI for https://polomaps.com; below, `polomaps` means that path. Every command prints exactly one JSON document on stdout; progress goes to stderr.
- Write commands (marked in the table) print a dry run without `--confirm`. Show the user the dry run and get an explicit yes before rerunning with `--confirm`.
- A Task that spans several logins or sites is never one command: chain commands from each CLI skill.
- Session, network and input failures are handled here. Only Drift, bugs (a bot block that keeps happening is one), and missing Tasks go to the `hvaskerder-feedback` skill.

## Commands

<!-- commands:start -->
| Command | Flags | Does |
|---|---|---|
| `polomaps event list` | `[--from <from>]` first date an event is on, YYYY-MM-DD (default: today)<br>`[--to <to>]` last date an event is on, YYYY-MM-DD (default: the same as --from)<br>`[--city <kbh>]` the city, by its word in <city>.hvaskerder.dk (default kbh: Københavns and Frederiksberg Kommune)<br>`[--query <query>]` words that must all be in the title, the venue or the text (any case, accents ignored)<br>`[--include-cancelled]` also events whose title says they are cancelled<br>`[--limit <n>]` most events to return (default 40) | What Polomaps lists in Copenhagen on a day or period, soonest first: events it picks from the Instagram feeds of the venues, restaurants, bars and cinemas in its city guide, each with date, start when known, venue and a link to its Instagram post; no prices, and no event over more than 3 days |
<!-- commands:end -->

Built-ins: `help` (commands, flags, exit codes as JSON; `<command> --help` prints one command's flags), `check [--op <name>] [--writes]`, `doctor`, `version`, and `login` when the site needs one. Global flags: `--account <id>`, `--confirm`.

Run the command the user's question needs. There is no setup step; recover only on failure.

## Reading the rows

Source: **Polomaps** (https://polomaps.com), which picks events from the Instagram feeds of the places in its Copenhagen guide. The list comes from Polomaps, but each row's `url` is the event's Instagram post, or the account's profile when Polomaps names no post. Name Polomaps as where the list comes from, and give the row's `url`.

- **Dates and starts are Polomaps' reading of the post**, and sometimes wrong: tell the user to check the post before going. `time` is null when unknown. Polomaps writes 19:00 when the post names no start, so 19:00 is given as null too.
- **No prices:** `priceDKK`, `priceText` and `free` are always null, which means unknown, never free.
- **Left out:** events over more than 3 days (exhibitions, a play's run), since Polomaps does not say which days they are on.
- `account` is the Instagram account that posted it. `point` is the venue's, from Polomaps' guide; `address` is always null.
- `complete: false` means something may be missing: the period takes in today (events that are over are dropped), a row could not be read, or the period goes past the 80 events Polomaps lists in full.

## When it fails

A failure is `{"error": {"kind", "message", "next", ...}}` with a fixed exit code. Do what `next` says:

| Exit / case | kind | Do |
|---|---|---|
| `bin/polomaps` missing | | Run `bash <this skill's folder>/install.sh` once (Git Bash on Windows), then retry |
| 1 | bug | Tell the user and offer to file it with `hvaskerder-feedback`, passing the envelope. File only on a yes |
| 2 | input | Fix the flags (see `polomaps help`) |
| 2, error lists accounts | input | Ask the user which account, then pass `--account <id>` on this and later calls |
| 3 | drift | Stop. Offer to file it with `hvaskerder-feedback`, passing the envelope. File only on a yes |
| 4 | session | Run `polomaps login`; the user signs in in the Chrome window; rerun the command (only skills with `login` exit 4) |
| 5 | network | Tell the user the site isn't responding, and stop |
| 5, error has `blocked` | network | Tell the user the site refused the request as automated traffic, and stop; do not retry to find out. Ask the user whether it happens every time; if so, offer a bug report with `hvaskerder-feedback` (the site blocks the CLI). File only on a yes |
| 5, `blocked` is `sign-in-wall` | network | Tell the user the site showed its sign-in page instead, as it does to busy signed-out visitors, and stop; do not retry now or work around it. Try again in a few hours; offer a bug report only if it still happens after a day |
| The CLI can't do what the user asked | | Offer a feature request with `hvaskerder-feedback` |
| The user asks whether it works, or a failure looks odd | | Run `polomaps check` and report what it prints |

On Drift the site has changed away from what the CLI understands. Stop the task there. Answer only from what the CLI returns: never work around Drift with `curl`, raw API calls or the browser, because that answer would rest on a response nobody has checked.

## When NOT to use

- A venue's own programme when the venue has its own source (`vega event list`, `absalon event list`, `taphouse event list` …): Polomaps picks from Instagram and may miss or lag behind it.
- Other cities, or Polomaps' guide to places: the CLI reads only events, and `--city` takes only Copenhagen. Polomaps also has Aarhus and cities abroad, not Svendborg.
- Anything the Commands table does not list: offer a feature request instead of improvising, except what the lines at the end of this list name, which the user always does on the site.
- Bulk scraping or automated polling of the site.
<!-- never:start -->
- Signing up, saving, liking or sending anything to Polomaps is the user's own, on the site. The CLI never sends `POST /*`; the user does it on the site.
- Signing up, saving, liking or sending anything to Polomaps is the user's own, on the site. The CLI never sends `PUT /*`; the user does it on the site.
- Signing up, saving, liking or sending anything to Polomaps is the user's own, on the site. The CLI never sends `PATCH /*`; the user does it on the site.
- Signing up, saving, liking or sending anything to Polomaps is the user's own, on the site. The CLI never sends `DELETE /*`; the user does it on the site.
<!-- never:end -->
