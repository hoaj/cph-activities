---
name: sjaellandsgadebad
description: "Use when the user asks for saunagus (a guided sauna session, aufguss), a sauna evening or another event at Sjællandsgade Bad, the bath house an association runs at Sjællandsgade 12A on Nørrebro, Copenhagen, or what is on there on a day, a weekend or in a period: the Sunday and Thursday gus for all genders, the Tuesday gus for women and for men, holiday and themed gus, Midnatsbadet, Queer Run Club, croquis, foot bath and sing-along. Reads the bath's ticket list on place2book: each showing with start, end, sold-out state and its ticket page. Read only."
---
<!-- version: 0.71.1 -->

# sjaellandsgadebad

- `bin/sjaellandsgadebad` (`bin/sjaellandsgadebad.exe` on Windows) in this skill's folder is a CLI for Sjællandsgade Bad's ticket list on https://place2book.com (the bath's own site, https://www.sjaellandsgadebad.dk, holds no dates); below, `sjaellandsgadebad` means that path. Every command prints exactly one JSON document on stdout; progress goes to stderr.
- Write commands (marked in the table) print a dry run without `--confirm`. Show the user the dry run and get an explicit yes before rerunning with `--confirm`.
- A Task that spans several logins or sites is never one command: chain commands from each CLI skill.
- Session, network and input failures are handled here. Only Drift, bugs (a bot block that keeps happening is one), and missing Tasks go to the `cph-activities-feedback` skill.

## Commands

<!-- commands:start -->
| Command | Flags | Does |
|---|---|---|
| `sjaellandsgadebad event list` | `[--from <from>]` first date an event is on, YYYY-MM-DD (default: today)<br>`[--to <to>]` last date an event is on, YYYY-MM-DD (default: the same as --from)<br>`[--query <query>]` words that must all be in the title (any case, accents ignored)<br>`[--include-cancelled]` also showings the bath marks as cancelled or postponed<br>`[--limit <n>]` most events to return (default 40) | What is on at Sjællandsgade Bad (Sjællandsgade 12A, Nørrebro), the association-run bath house, on a day or period, soonest first: saunagus sessions (Sunday and Thursday gus for all genders, Tuesday gus for women and for men, holiday and themed gus), Midnatsbadet, a run club, croquis and foot bath with sing-along, each showing with start, end, sold-out state and the place2book ticket link; no price or text |
<!-- commands:end -->

Built-ins: `help` (commands, flags, exit codes as JSON; `<command> --help` prints one command's flags), `check [--op <name>] [--writes]`, `doctor`, `version`, and `login` when the site needs one. Global flags: `--account <id>`, `--confirm`.

Run the command the user's question needs. There is no setup step; recover only on failure.

## Reading the rows

Source: **Sjællandsgade Bad** (https://www.sjaellandsgadebad.dk), its tickets sold on place2book. Name it when you present a row, and give the row's `url`. One run is one request for the bath's whole list, which reaches a few months ahead; tickets are released two to three weeks before.

- **Each showing is a row**: two Sunday gus at 11 and 13 are two rows. Give the user one line with the starts.
- **A gus for women or for men** (`Tirsdagsgus for kvinder`, `for herrer`) is open to all of that group; `for alle køn` to everyone.
- A gus lasts an hour, three rounds with breaks; the doors open 20 minutes before and close 5 minutes before. Bring two towels; swimwear is optional; tickets are not refunded. The bath's own site says so: https://www.sjaellandsgadebad.dk/saunagus.
- **No price and no text**: place2book's list gives neither (it shows prices only inside a purchase), so `priceDKK`, `free`, `priceText` and `description` are always null. Never guess a price: point to the `ticketUrl`.
- `soldOut` is true when place2book says so. In the cold months most gus are sold out weeks ahead; there is no waiting list, though one may come early and hope for a free place.
- `endTime` is null when the list gives the start as the end too (a run club).
- `cancelled` is true only when the title says so; the word is left out of `title`. Cancelled showings are left out unless you pass `--include-cancelled`.
- The yearly membership the list also sells (`Støt Badet og bliv medlem`) is no showing and never a row.
- `--query` searches the title.
- `complete: false` means something may be missing: `unreadable` counts showings in the period that could not be read (say so instead of "no more"), the `--limit` cut the list, the list was longer than one page, or the period takes in today (place2book drops a showing once it is over).

## When it fails

A failure is `{"error": {"kind", "message", "next", ...}}` with a fixed exit code. Do what `next` says:

| Exit / case | kind | Do |
|---|---|---|
| `bin/sjaellandsgadebad` missing | | Run `bash <this skill's folder>/install.sh` once (Git Bash on Windows), then retry |
| 1 | bug | Tell the user and offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 2 | input | Fix the flags (see `sjaellandsgadebad help`) |
| 2, error lists accounts | input | Ask the user which account, then pass `--account <id>` on this and later calls |
| 3 | drift | Stop. Offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 4 | session | Run `sjaellandsgadebad login`; the user signs in in the Chrome window; rerun the command (only skills with `login` exit 4) |
| 5 | network | Tell the user the site isn't responding, and stop |
| 5, error has `blocked` | network | Tell the user the site refused the request as automated traffic, and stop; do not retry to find out. Ask the user whether it happens every time; if so, offer a bug report with `cph-activities-feedback` (the site blocks the CLI). File only on a yes |
| 5, `blocked` is `sign-in-wall` | network | Tell the user the site showed its sign-in page instead, as it does to busy signed-out visitors, and stop; do not retry now or work around it. Try again in a few hours; offer a bug report only if it still happens after a day |
| The CLI can't do what the user asked | | Offer a feature request with `cph-activities-feedback` |
| The user asks whether it works, or a failure looks odd | | Run `sjaellandsgadebad check` and report what it prints |

On Drift the site has changed away from what the CLI understands. Stop the task there. Answer only from what the CLI returns: never work around Drift with `curl`, raw API calls or the browser, because that answer would rest on a response nobody has checked.

## When NOT to use

- Buying tickets or joining a waiting list: never. Give the user the `ticketUrl`.
- The bath's opening hours for plain bathing and sauna, and its prices: the CLI reads only the dated showings. Give https://www.sjaellandsgadebad.dk.
- Other saunas: use `rort event list` (Rört's sauna on Thoravej), or `kultunaut event list` for the rest of the city.
- Anything the Commands table does not list: offer a feature request instead of improvising, except what the lines at the end of this list name, which the user always does on the site.
- Bulk scraping or automated polling of the site.
<!-- never:start -->
- Buying tickets, joining a waiting list or signing up for the newsletter is the user's own, on place2book. The CLI never sends `POST /*`; the user does it on the site.
- Buying tickets, joining a waiting list or signing up for the newsletter is the user's own, on place2book. The CLI never sends `PUT /*`; the user does it on the site.
- Buying tickets, joining a waiting list or signing up for the newsletter is the user's own, on place2book. The CLI never sends `PATCH /*`; the user does it on the site.
- Buying tickets, joining a waiting list or signing up for the newsletter is the user's own, on place2book. The CLI never sends `DELETE /*`; the user does it on the site.
- place2book's robots.txt disallows its event_api. The CLI never sends `/*/event_api*`; the user does it on the site.
- place2book's robots.txt disallows it, and it is a purchase. The CLI never sends `/*/purchase_completed_sales_workflow*`; the user does it on the site.
<!-- never:end -->
