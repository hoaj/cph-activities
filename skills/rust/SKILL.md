---
name: rust
description: "Use when the user asks for a concert, a club night, hip hop, metal or rock tribute bands, or a free Latin night at RUST (Guldbergsgade 8, Nørrebro) or its bar Conga, or what is on there on a day, a weekend or in a period. Reads the venue's own programme on rust.dk: concerts, the weekend's nightclub (21+), RUST In Peace and Alterlatino, with doors, start, price, age limit, sold out, the event's text and the ticket link. Read only."
---
<!-- version: 0.72.2 -->

# rust

- `bin/rust` (`bin/rust.exe` on Windows) in this skill's folder is a CLI for https://rust.dk; below, `rust` means that path. Every command prints exactly one JSON document on stdout; progress goes to stderr.
- Write commands (marked in the table) print a dry run without `--confirm`. Show the user the dry run and get an explicit yes before rerunning with `--confirm`.
- A Task that spans several logins or sites is never one command: chain commands from each CLI skill.
- Session, network and input failures are handled here. Only Drift, bugs (a bot block that keeps happening is one), and missing Tasks go to the `cph-activities-feedback` skill.

## Commands

<!-- commands:start -->
| Command | Flags | Does |
|---|---|---|
| `rust event list` | `[--from <from>]` first date an event is on, YYYY-MM-DD (default: today)<br>`[--to <to>]` last date an event is on, YYYY-MM-DD (default: the same as --from)<br>`[--query <query>]` words that must all be in the title, the category or the text (any case, accents ignored)<br>`[--include-cancelled]` also events the programme marks as cancelled or postponed<br>`[--limit <n>]` most events to return (default 40) | Upcoming events at RUST (Guldbergsgade 8, Nørrebro) on a day or period, soonest first: concerts, the weekend's hip hop nightclub, the free Latin nights at Conga and tribute bands, with doors, start, price, age limit, the event's text and the ticket link |
<!-- commands:end -->

Built-ins: `help` (commands, flags, exit codes as JSON; `<command> --help` prints one command's flags), `check [--op <name>] [--writes]`, `doctor`, `version`, and `login` when the site needs one. Global flags: `--account <id>`, `--confirm`.

Run the command the user's question needs. There is no setup step; recover only on failure.

## Reading the rows

Source: **RUST** (https://rust.dk). Name it when you present a row, and give the row's `ticketUrl` when it has one, else its `url`. One run is one load of the front page, which carries the whole programme.

- `category` is the programme's own: `Koncert`; `NATKLUB`, the hip hop nightclub on Fridays and Saturdays from 23:00; `RUST IN PEACE`, hard rock, metal and tribute bands; `CONGA`, the free Latin night Alterlatino in the bar Conga on Wednesdays; `Festival`.
- `time` is when the concert starts, `doorsTime` when the doors open; when the programme gives only the doors, `time` is the doors too (the nightclub, Conga). Both are null when it gives neither (a festival). The page gives no end.
- **Elsewhere:** `RUST Sleeps Around - <house>` is a concert RUST holds in another house: `venue` is that house and `address` is null. Say so.
- **Prices:** `priceDKK` is the ticket's. `free` is true for Conga. The nightclub has no ticket: its price stands in `description` (free the first hour, then an entrance).
- `ageFrom` is the limit the text gives, 21 for the nightclub. Null is unknown, not "all ages": most concerts name none.
- `soldOut` is true when the title says `UDSOLGT`; the word, and `FÅ BILLETTER`, are left out of `title`.
- `url` opens the programme on the front page: the events have no page there.
- `--query` searches the title, the category and the text.
- **Cancelled and postponed events** are left out unless you pass `--include-cancelled`; then `cancelled` is true on them.
- `complete: false` means something may be missing: `unreadable` counts entries in the period (or with no readable date) that could not be read (say so instead of "no more"), the `--limit` cut the list, or the period takes in today or earlier (the programme is of upcoming events, and may drop tonight's once it has begun).

## When it fails

A failure is `{"error": {"kind", "message", "next", ...}}` with a fixed exit code. Do what `next` says:

| Exit / case | kind | Do |
|---|---|---|
| `bin/rust` missing | | Run `bash <this skill's folder>/install.sh` once (Git Bash on Windows), then retry |
| 1 | bug | Tell the user and offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 2 | input | Fix the flags (see `rust help`) |
| 2, error lists accounts | input | Ask the user which account, then pass `--account <id>` on this and later calls |
| 3 | drift | Stop. Offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 4 | session | Run `rust login`; the user signs in in the Chrome window; rerun the command (only skills with `login` exit 4) |
| 5 | network | Tell the user the site isn't responding, and stop |
| 5, error has `blocked` | network | Tell the user the site refused the request as automated traffic, and stop; do not retry to find out. Ask the user whether it happens every time; if so, offer a bug report with `cph-activities-feedback` (the site blocks the CLI). File only on a yes |
| 5, `blocked` is `sign-in-wall` | network | Tell the user the site showed its sign-in page instead, as it does to busy signed-out visitors, and stop; do not retry now or work around it. Try again in a few hours; offer a bug report only if it still happens after a day |
| The CLI can't do what the user asked | | Offer a feature request with `cph-activities-feedback` |
| The user asks whether it works, or a failure looks odd | | Run `rust check` and report what it prints |

On Drift the site has changed away from what the CLI understands. Stop the task there. Answer only from what the CLI returns: never work around Drift with `curl`, raw API calls or the browser, because that answer would rest on a response nobody has checked.

## When NOT to use

- Buying tickets: never. Give the user the `ticketUrl` (mostly Ticketmaster), which the user opens; never fetch it.
- Other concert venues and clubs: use `vega event list`, `culturebox event list`, `hangaren event list` or `kultunaut event list`.
- Anything the Commands table does not list: offer a feature request instead of improvising, except what the lines at the end of this list name, which the user always does on the site.
- Bulk scraping or automated polling of the site.
<!-- never:start -->
- Buying tickets, signing up or sending anything to RUST is the user's own, on the site. The CLI never sends `POST /*`; the user does it on the site.
- Buying tickets, signing up or sending anything to RUST is the user's own, on the site. The CLI never sends `PUT /*`; the user does it on the site.
- Buying tickets, signing up or sending anything to RUST is the user's own, on the site. The CLI never sends `PATCH /*`; the user does it on the site.
- Buying tickets, signing up or sending anything to RUST is the user's own, on the site. The CLI never sends `DELETE /*`; the user does it on the site.
- The site's WordPress sign-in and admin are not for this CLI. The CLI never sends `/wp-admin*`; the user does it on the site.
- The site's WordPress sign-in and admin are not for this CLI. The CLI never sends `/wp-login.php*`; the user does it on the site.
- The site's WordPress sign-in and admin are not for this CLI. The CLI never sends `/xmlrpc.php*`; the user does it on the site.
<!-- never:end -->
