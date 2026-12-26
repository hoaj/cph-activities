---
name: forelsketienfart
description: "Use when the user asks about speed dating or other events for singles in Copenhagen by Forelsket i en fart (forelsketienfart.dk), on a day or in a period: speed dating by age group, mingle evenings (Pool, Matchbox), parties. Reads the events its shop sells tickets for: date, when the doors open, price, sold out or not, text and the page that sells the ticket; not the place, which is on that page. Read only."
---
<!-- version: 0.74.5 -->

# forelsketienfart

- `bin/forelsketienfart` (`bin/forelsketienfart.exe` on Windows) in this skill's folder is a CLI for https://forelsketienfart.dk; below, `forelsketienfart` means that path. Every command prints exactly one JSON document on stdout; progress goes to stderr.
- Write commands (marked in the table) print a dry run without `--confirm`. Show the user the dry run and get an explicit yes before rerunning with `--confirm`.
- A Task that spans several logins or sites is never one command: chain commands from each CLI skill.
- Session, network and input failures are handled here. Only Drift, bugs (a bot block that keeps happening is one), and missing Tasks go to the `hvaskerder-feedback` skill.

## Commands

<!-- commands:start -->
| Command | Flags | Does |
|---|---|---|
| `forelsketienfart event list` | `[--from <from>]` first date, YYYY-MM-DD (default: today)<br>`[--to <to>]` last date, YYYY-MM-DD (default: the same as --from)<br>`[--city <kbh>]` the city, by its word in <city>.hvaskerder.dk (default kbh: Københavns and Frederiksberg Kommune)<br>`[--include-cancelled]` also events marked as cancelled («aflyst»)<br>`[--limit <n>]` most events to return (default 40) | Upcoming singles events of Forelsket i en fart in Copenhagen, from its shop's Copenhagen events collection, on a day or period, soonest first: speed dating by age group (15–17 men and women, about 2.5 hours), mingle evenings (Pool, Matchbox) and parties, with when the doors open (speed dating), price per ticket, whether every ticket is sold out, text and the page that sells the ticket. The place is not given: it is on the event's page |
<!-- commands:end -->

Built-ins: `help` (commands, flags, exit codes as JSON; `<command> --help` prints one command's flags), `check [--op <name>] [--writes]`, `doctor`, `version`, and `login` when the site needs one. Global flags: `--account <id>`, `--confirm`.

Run the command the user's question needs. There is no setup step; recover only on failure.

## When it fails

A failure is `{"error": {"kind", "message", "next", ...}}` with a fixed exit code. Do what `next` says:

| Exit / case | kind | Do |
|---|---|---|
| `bin/forelsketienfart` missing | | Run `bash <this skill's folder>/install.sh` once (Git Bash on Windows), then retry |
| 1 | bug | Tell the user and offer to file it with `hvaskerder-feedback`, passing the envelope. File only on a yes |
| 2 | input | Fix the flags (see `forelsketienfart help`) |
| 2, error lists accounts | input | Ask the user which account, then pass `--account <id>` on this and later calls |
| 3 | drift | Stop. Offer to file it with `hvaskerder-feedback`, passing the envelope. File only on a yes |
| 4 | session | Run `forelsketienfart login`; the user signs in in the Chrome window; rerun the command (only skills with `login` exit 4) |
| 5 | network | Tell the user the site isn't responding, and stop |
| 5, error has `blocked` | network | Tell the user the site refused the request as automated traffic, and stop; do not retry to find out. Ask the user whether it happens every time; if so, offer a bug report with `hvaskerder-feedback` (the site blocks the CLI). File only on a yes |
| 5, `blocked` is `sign-in-wall` | network | Tell the user the site showed its sign-in page instead, as it does to busy signed-out visitors, and stop; do not retry now or work around it. Try again in a few hours; offer a bug report only if it still happens after a day |
| The CLI can't do what the user asked | | Offer a feature request with `hvaskerder-feedback` |
| The user asks whether it works, or a failure looks odd | | Run `forelsketienfart check` and report what it prints |

On Drift the site has changed away from what the CLI understands. Stop the task there. Answer only from what the CLI returns: never work around Drift with `curl`, raw API calls or the browser, because that answer would rest on a response nobody has checked.

## When NOT to use

- Buying a ticket or joining a waiting list: never. Give the user `ticketUrl`, the event's page, which also names the place.
- Events in Aarhus, the only other city the shop has events in, and the English-language events: not covered. `--city` takes only Copenhagen, and reads the shop's collection of events there.
- Anything the Commands table does not list: offer a feature request instead of improvising, except what the lines at the end of this list name, which the user always does on the site.
- Bulk scraping or automated polling of the site.
<!-- never:start -->
- Buying a ticket, joining a waiting list or sending anything to Forelsket i en fart is the user's own, on the site. The CLI never sends `POST /*`; the user does it on the site.
- Buying a ticket, joining a waiting list or sending anything to Forelsket i en fart is the user's own, on the site. The CLI never sends `PUT /*`; the user does it on the site.
- Buying a ticket, joining a waiting list or sending anything to Forelsket i en fart is the user's own, on the site. The CLI never sends `PATCH /*`; the user does it on the site.
- Buying a ticket, joining a waiting list or sending anything to Forelsket i en fart is the user's own, on the site. The CLI never sends `DELETE /*`; the user does it on the site.
- The shop's robots.txt disallows this part of the site. The CLI never sends `/cart*`; the user does it on the site.
- The shop's robots.txt disallows this part of the site. The CLI never sends `/checkout*`; the user does it on the site.
- The shop's robots.txt disallows this part of the site. The CLI never sends `/account*`; the user does it on the site.
- The shop's robots.txt disallows this part of the site. The CLI never sends `/orders*`; the user does it on the site.
<!-- never:end -->
