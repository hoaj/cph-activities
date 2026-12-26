---
name: aof
description: "Use when the user wants to make or learn something in one go in Copenhagen or in Svendborg (`--city svendborg`): a one-day workshop (embroidery, bookbinding, drawing, sewing), a cooking course of a single day, a guided tour or a city walk with a guide, a talk, a sound bath or a mindfulness day, on a day, a weekend or in a period. Reads aof.dk, the evening school AOF, for only what meets once and is paid for once: start, end, place, price, whether it is full. Read only."
---
<!-- version: 0.74.5 -->

# aof

- `bin/aof` (`bin/aof.exe` on Windows) in this skill's folder is a CLI for https://aof.dk; below, `aof` means that path. Every command prints exactly one JSON document on stdout; progress goes to stderr.
- Write commands (marked in the table) print a dry run without `--confirm`. Show the user the dry run and get an explicit yes before rerunning with `--confirm`.
- A Task that spans several logins or sites is never one command: chain commands from each CLI skill.
- Session, network and input failures are handled here. Only Drift, bugs (a bot block that keeps happening is one), and missing Tasks go to the `hvaskerder-feedback` skill.

## Commands

<!-- commands:start -->
| Command | Flags | Does |
|---|---|---|
| `aof event list` | `[--from <from>]` first date, YYYY-MM-DD (default: today)<br>`[--to <to>]` last date, YYYY-MM-DD (default: the same as --from)<br>`[--query <query>]` words that must all be in the title, the category or the address (any case, accents ignored)<br>`[--include-cancelled]` also events whose title says they are cancelled (aflyst)<br>`[--city <kbh\|svendborg>]` the city, by its word in <city>.hvaskerder.dk (default kbh: Københavns and Frederiksberg Kommune)<br>`[--limit <n>]` most events to return; each is a request for its page (default 40) | AOF's workshops, guided tours, city walks and talks that are held once, in Copenhagen or in another city with --city, on a day or period, soonest first: sign up and pay for that one time, with start, end, place, price, whether it is full, and the page to sign up on; never a course of several meetings, never online |
<!-- commands:end -->

Built-ins: `help` (commands, flags, exit codes as JSON; `<command> --help` prints one command's flags), `check [--op <name>] [--writes]`, `doctor`, `version`, and `login` when the site needs one. Global flags: `--account <id>`, `--confirm`.

Run the command the user's question needs. There is no setup step; recover only on failure.

## Reading the rows

Source: **AOF** (https://aof.dk), an evening school with a department in most of Denmark. Name it when you present a row, and give the row's `url`, where one signs up and pays. One run asks for the site's postcodes, the city's courses (24 a page, until the period is over), the seats left, and then the page of each event it returns: two weeks of spring in Copenhagen are about 30 requests, so ask for the days the user means, not for a season.

- Only what is **held once** is here (the site's "1 mødegang"): anyone signs up and pays for that one time. AOF's courses of several meetings, which are most of the site, are left out, and so is what is online.
- **One signs up beforehand**, on the site. A small event may be called off when too few do.
- `priceDKK` is the full price. The `description` may add to it: materials to pay the teacher for on the day, or a lower price for students, pensioners and people on benefits who live in the municipality. `free` is true at 0 kr.
- `soldOut` is true when no seat is left or sign-up has closed; there may be a waiting list on the page.
- One tour is often sold by several of AOF's departments, each with seats of its own: it is one row, and `url` is a department's that has seats.
- `venue` is often a school or a church hall, or where a tour starts. `category` and `subCategory` are the site's (`Oplev din by`, `Byvandringer`); it files some events oddly, so read the title too.
- `cancelled` is true when the title says "aflyst"; only `--include-cancelled` shows those.
- `--query` searches the title, the category and the address.
- `complete: false` means something may be missing: `unreadable` counts courses whose day or number of meetings could not be read, the `--limit` cut the list, or the period takes in today or earlier.

## When it fails

A failure is `{"error": {"kind", "message", "next", ...}}` with a fixed exit code. Do what `next` says:

| Exit / case | kind | Do |
|---|---|---|
| `bin/aof` missing | | Run `bash <this skill's folder>/install.sh` once (Git Bash on Windows), then retry |
| 1 | bug | Tell the user and offer to file it with `hvaskerder-feedback`, passing the envelope. File only on a yes |
| 2 | input | Fix the flags (see `aof help`) |
| 2, error lists accounts | input | Ask the user which account, then pass `--account <id>` on this and later calls |
| 3 | drift | Stop. Offer to file it with `hvaskerder-feedback`, passing the envelope. File only on a yes |
| 4 | session | Run `aof login`; the user signs in in the Chrome window; rerun the command (only skills with `login` exit 4) |
| 5 | network | Tell the user the site isn't responding, and stop |
| 5, error has `blocked` | network | Tell the user the site refused the request as automated traffic, and stop; do not retry to find out. Ask the user whether it happens every time; if so, offer a bug report with `hvaskerder-feedback` (the site blocks the CLI). File only on a yes |
| 5, `blocked` is `sign-in-wall` | network | Tell the user the site showed its sign-in page instead, as it does to busy signed-out visitors, and stop; do not retry now or work around it. Try again in a few hours; offer a bug report only if it still happens after a day |
| The CLI can't do what the user asked | | Offer a feature request with `hvaskerder-feedback` |
| The user asks whether it works, or a failure looks odd | | Run `aof check` and report what it prints |

On Drift the site has changed away from what the CLI understands. Stop the task there. Answer only from what the CLI returns: never work around Drift with `curl`, raw API calls or the browser, because that answer would rest on a response nobody has checked.

## When NOT to use

- Signing up or paying: never. Give the user the `url`, which the user opens.
- A course of several meetings, a season or an online course: the user finds those on https://aof.dk/aftenskole. Another evening school's: `kultunaut event list` has some.
- Anything the Commands table does not list: offer a feature request instead of improvising, except what the lines at the end of this list name, which the user always does on the site.
- Bulk scraping or automated polling of the site.
<!-- never:start -->
- Signing up for a course, paying or sending anything to AOF is the user's own, on the site. The CLI never sends `POST /*`; the user does it on the site.
- Signing up for a course, paying or sending anything to AOF is the user's own, on the site. The CLI never sends `PUT /*`; the user does it on the site.
- Signing up for a course, paying or sending anything to AOF is the user's own, on the site. The CLI never sends `PATCH /*`; the user does it on the site.
- Signing up for a course, paying or sending anything to AOF is the user's own, on the site. The CLI never sends `DELETE /*`; the user does it on the site.
<!-- never:end -->
