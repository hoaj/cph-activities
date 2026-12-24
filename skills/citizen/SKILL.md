---
name: citizen
description: "Use when the user asks what is on at Citizen, the cocktail bar on Valkendorfsgade in the city centre of Copenhagen, on a day or in a period: stand-up comedy nights in Danish and English (Cocktails & Comedy), live podcasts, the odd party. Reads its upcoming-events page on citizencph.dk: start, cheapest ticket, sold out or not, and the booking link. Read only."
---
<!-- version: 0.74.3 -->

# citizen

- `bin/citizen` (`bin/citizen.exe` on Windows) in this skill's folder is a CLI for https://citizencph.dk; below, `citizen` means that path. Every command prints exactly one JSON document on stdout; progress goes to stderr.
- Write commands (marked in the table) print a dry run without `--confirm`. Show the user the dry run and get an explicit yes before rerunning with `--confirm`.
- A Task that spans several logins or sites is never one command: chain commands from each CLI skill.
- Session, network and input failures are handled here. Only Drift, bugs (a bot block that keeps happening is one), and missing Tasks go to the `cph-activities-feedback` skill.

## Commands

<!-- commands:start -->
| Command | Flags | Does |
|---|---|---|
| `citizen event list` | `[--from <from>]` first date, YYYY-MM-DD (default: today)<br>`[--to <to>]` last date, YYYY-MM-DD (default: the same as --from)<br>`[--include-cancelled]` also cancelled showings (the page lists none, so this changes nothing)<br>`[--limit <n>]` most showings to return (default 40) | Upcoming showings at Citizen (cocktail bar, Valkendorfsgade 22, city centre): Danish and English stand-up comedy nights, live podcasts and the odd party, from its upcoming-events page, on a day or period, soonest first, with start time, the cheapest ticket price, whether it is sold out and the booking link |
<!-- commands:end -->

Built-ins: `help` (commands, flags, exit codes as JSON; `<command> --help` prints one command's flags), `check [--op <name>] [--writes]`, `doctor`, `version`, and `login` when the site needs one. Global flags: `--account <id>`, `--confirm`.

Run the command the user's question needs. There is no setup step; recover only on failure.

## When it fails

A failure is `{"error": {"kind", "message", "next", ...}}` with a fixed exit code. Do what `next` says:

| Exit / case | kind | Do |
|---|---|---|
| `bin/citizen` missing | | Run `bash <this skill's folder>/install.sh` once (Git Bash on Windows), then retry |
| 1 | bug | Tell the user and offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 2 | input | Fix the flags (see `citizen help`) |
| 2, error lists accounts | input | Ask the user which account, then pass `--account <id>` on this and later calls |
| 3 | drift | Stop. Offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 4 | session | Run `citizen login`; the user signs in in the Chrome window; rerun the command (only skills with `login` exit 4) |
| 5 | network | Tell the user the site isn't responding, and stop |
| 5, error has `blocked` | network | Tell the user the site refused the request as automated traffic, and stop; do not retry to find out. Ask the user whether it happens every time; if so, offer a bug report with `cph-activities-feedback` (the site blocks the CLI). File only on a yes |
| 5, `blocked` is `sign-in-wall` | network | Tell the user the site showed its sign-in page instead, as it does to busy signed-out visitors, and stop; do not retry now or work around it. Try again in a few hours; offer a bug report only if it still happens after a day |
| The CLI can't do what the user asked | | Offer a feature request with `cph-activities-feedback` |
| The user asks whether it works, or a failure looks odd | | Run `citizen check` and report what it prints |

On Drift the site has changed away from what the CLI understands. Stop the task there. Answer only from what the CLI returns: never work around Drift with `curl`, raw API calls or the browser, because that answer would rest on a response nobody has checked.

## When NOT to use

- Booking a ticket or buying a gift card: never. Give the user `ticketUrl` (the showing's booking page) or `url`.
- What a show is about: the page shows only titles; give the user `url`, the show's page on citizencph.dk.
- Other comedy venues: use `icc event list`, `billetto event list` and the other skills.
- Anything the Commands table does not list: offer a feature request instead of improvising, except what the lines at the end of this list name, which the user always does on the site.
- Bulk scraping or automated polling of the site.
<!-- never:start -->
- Booking, buying gift cards or sending anything to Citizen is the user's own, on the site. The CLI never sends `POST /*`; the user does it on the site.
- Booking, buying gift cards or sending anything to Citizen is the user's own, on the site. The CLI never sends `PUT /*`; the user does it on the site.
- Booking, buying gift cards or sending anything to Citizen is the user's own, on the site. The CLI never sends `PATCH /*`; the user does it on the site.
- Booking, buying gift cards or sending anything to Citizen is the user's own, on the site. The CLI never sends `DELETE /*`; the user does it on the site.
- Citizen's robots.txt disallows this part of the site. The CLI never sends `/checkout/*`; the user does it on the site.
- Citizen's robots.txt disallows this part of the site. The CLI never sends `/*/checkout/*`; the user does it on the site.
- Citizen's robots.txt disallows this part of the site. The CLI never sends `/booking/*`; the user does it on the site.
- Citizen's robots.txt disallows this part of the site. The CLI never sends `/*/booking/*`; the user does it on the site.
<!-- never:end -->
