---
name: saunasvala
description: Use when the user asks for a saunagus (aufguss, a guided sauna session) with Sauna Svala, the mobile sauna by the canal at Sluseholmen in Copenhagen's Sydhavnen, or what it has on a day, a weekend or in a period (Saunagus, Fredags-gus, DETOX, Kvindegus for women, the New Year ritual, the course for gus masters). Reads its booking pages on sauna-svala.understory.io, each session with start, end, lowest ticket price, sold out or not, and the booking link. Single tickets, no membership. Read only.
---
<!-- version: 0.74.4 -->

# saunasvala

- `bin/saunasvala` (`bin/saunasvala.exe` on Windows) in this skill's folder is a CLI for https://sauna-svala.understory.io; below, `saunasvala` means that path. Every command prints exactly one JSON document on stdout; progress goes to stderr.
- Write commands (marked in the table) print a dry run without `--confirm`. Show the user the dry run and get an explicit yes before rerunning with `--confirm`.
- A Task that spans several logins or sites is never one command: chain commands from each CLI skill.
- Session, network and input failures are handled here. Only Drift, bugs (a bot block that keeps happening is one), and missing Tasks go to the `cph-activities-feedback` skill.

## Commands

<!-- commands:start -->
| Command | Flags | Does |
|---|---|---|
| `saunasvala event list` | `[--from <from>]` first date a session is on, YYYY-MM-DD (default: today)<br>`[--to <to>]` last date a session is on, YYYY-MM-DD (default: the same as --from)<br>`[--query <query>]` words that must all be in the title or the text (any case, accents ignored)<br>`[--include-cancelled]` also sessions the booking page marks as cancelled<br>`[--limit <n>]` most sessions to return (default 40) | Sauna Svala's guided saunagus sessions in Copenhagen on a day or period, soonest first: Saunagus, Fredags-gus, DETOX-gus, Kvindegus, New Year rituals and the gusmester course at Sluseholmen (Sydhavnen), each session with start, end, ticket price and sold-out flag; single tickets, no membership; sessions outside Københavns and Frederiksberg Kommune (Sneglen in Kastrup, Ishøj, Sweden) are left out |
<!-- commands:end -->

Built-ins: `help` (commands, flags, exit codes as JSON; `<command> --help` prints one command's flags), `check [--op <name>] [--writes]`, `doctor`, `version`, and `login` when the site needs one. Global flags: `--account <id>`, `--confirm`.

Run the command the user's question needs. There is no setup step; recover only on failure.

## Reading the rows

Source: **Sauna Svala** (https://sauna-svala.understory.io, its booking pages on Understory). Name it when you present a row, and give the row's `url`. One run is one request for the front page and one for each kind of gus on it, about a dozen; the dates reach a couple of months ahead.

- **Each session is a row**, with Understory's own id: two starts on a day are two rows.
- **Where:** `address` is the session's place, now always `Sluseholmen 2 - 4`. Sessions outside Københavns and Frederiksberg Kommune are **left out**: Sneglen at Amagerstrandvej 301 (2770, Tårnby, though the site writes "København S"), Ishøj and the retreat in Sweden. Say so when the user asks for those, and give the site's link. Gus at La Banchina is listed when the site has dates for it.
- **Prices:** `Fra 200 kr.` is the cheapest ticket, and `priceDKK` that amount; the checkout shows the others. Every ticket is for one session.
- **Members:** a session only for members would be left out, as the plugin lists only what is free or paid per time. Sauna Svala has none now.
- `soldOut` is true when no seat is left. `ticketUrl` opens the booking of that session, `url` the page of that kind of gus.
- `Kvindegus` is for women only: say so. `Holistisk Gusmester Kursus` is a course over two days: its row is on the first, with no `endTime`.
- `description` is the page's text about that kind of gus, the same for each of its sessions.
- `cancelled` is true only when the site marks a session so; those are left out unless you pass `--include-cancelled`. A session that is taken off the site is just gone.
- `--query` searches the title and the text.
- `complete: false` means something may be missing: `unreadable` counts sessions in the period (or with no readable date) whose start or place could not be read (say so instead of "no more"), the site could not get a page's dates, the `--limit` cut the list, or the period takes in today or earlier.

## When it fails

A failure is `{"error": {"kind", "message", "next", ...}}` with a fixed exit code. Do what `next` says:

| Exit / case | kind | Do |
|---|---|---|
| `bin/saunasvala` missing | | Run `bash <this skill's folder>/install.sh` once (Git Bash on Windows), then retry |
| 1 | bug | Tell the user and offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 2 | input | Fix the flags (see `saunasvala help`) |
| 2, error lists accounts | input | Ask the user which account, then pass `--account <id>` on this and later calls |
| 3 | drift | Stop. Offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 4 | session | Run `saunasvala login`; the user signs in in the Chrome window; rerun the command (only skills with `login` exit 4) |
| 5 | network | Tell the user the site isn't responding, and stop |
| 5, error has `blocked` | network | Tell the user the site refused the request as automated traffic, and stop; do not retry to find out. Ask the user whether it happens every time; if so, offer a bug report with `cph-activities-feedback` (the site blocks the CLI). File only on a yes |
| 5, `blocked` is `sign-in-wall` | network | Tell the user the site showed its sign-in page instead, as it does to busy signed-out visitors, and stop; do not retry now or work around it. Try again in a few hours; offer a bug report only if it still happens after a day |
| The CLI can't do what the user asked | | Offer a feature request with `cph-activities-feedback` |
| The user asks whether it works, or a failure looks odd | | Run `saunasvala check` and report what it prints |

On Drift the site has changed away from what the CLI understands. Stop the task there. Answer only from what the CLI returns: never work around Drift with `curl`, raw API calls or the browser, because that answer would rest on a response nobody has checked.

## When NOT to use

- Booking, gift cards or punch cards: never. Give the user the `ticketUrl` or the `url`.
- Other saunas: use `sjaellandsgadebad event list` for Sjællandsgade Bad and `rort event list` for Rört.
- Anything the Commands table does not list: offer a feature request instead of improvising, except what the lines at the end of this list name, which the user always does on the site.
- Bulk scraping or automated polling of the site.
<!-- never:start -->
- Booking a session, buying a gift card or punch card, or sending anything to Sauna Svala is the user's own, on the site. The CLI never sends `POST /*`; the user does it on the site.
- Booking a session, buying a gift card or punch card, or sending anything to Sauna Svala is the user's own, on the site. The CLI never sends `PUT /*`; the user does it on the site.
- Booking a session, buying a gift card or punch card, or sending anything to Sauna Svala is the user's own, on the site. The CLI never sends `PATCH /*`; the user does it on the site.
- Booking a session, buying a gift card or punch card, or sending anything to Sauna Svala is the user's own, on the site. The CLI never sends `DELETE /*`; the user does it on the site.
<!-- never:end -->
