---
name: mojo
description: "Use when the user asks for live blues, jazz, americana, soul or a jam session at Mojo Blues Bar (Løngangstræde 21C, Copenhagen K, by Rådhuspladsen), late-night live music in the city centre, or what is on at Mojo on a day, a weekend or in a period. Reads the bar's own calendar on mojo.dk: a concert or a jam nearly every evening, with start, price (often free), a line about the band and the ticket link. Read only."
---
<!-- version: 0.74.0 -->

# mojo

- `bin/mojo` (`bin/mojo.exe` on Windows) in this skill's folder is a CLI for https://mojo.dk; below, `mojo` means that path. Every command prints exactly one JSON document on stdout; progress goes to stderr.
- Write commands (marked in the table) print a dry run without `--confirm`. Show the user the dry run and get an explicit yes before rerunning with `--confirm`.
- A Task that spans several logins or sites is never one command: chain commands from each CLI skill.
- Session, network and input failures are handled here. Only Drift, bugs (a bot block that keeps happening is one), and missing Tasks go to the `cph-activities-feedback` skill.

## Commands

<!-- commands:start -->
| Command | Flags | Does |
|---|---|---|
| `mojo event list` | `[--from <from>]` first date an event is on, YYYY-MM-DD (default: today)<br>`[--to <to>]` last date an event is on, YYYY-MM-DD (default: the same as --from)<br>`[--query <query>]` words that must all be in the title or the text (any case, accents ignored)<br>`[--include-cancelled]` also events the calendar marks as cancelled or postponed<br>`[--limit <n>]` most events to return (default 40) | Upcoming live music at Mojo Blues Bar (Løngangstræde 21C, Copenhagen K) on a day or period, soonest first: blues, jazz, americana and jam nights nearly every evening, with start, price, a line about the band and the ticket link |
<!-- commands:end -->

Built-ins: `help` (commands, flags, exit codes as JSON; `<command> --help` prints one command's flags), `check [--op <name>] [--writes]`, `doctor`, `version`, and `login` when the site needs one. Global flags: `--account <id>`, `--confirm`.

Run the command the user's question needs. There is no setup step; recover only on failure.

## Reading the rows

Source: **Mojo Blues Bar** (https://mojo.dk). Name it when you present a row, and give the row's `ticketUrl` when it has one, else its `url`. One run is one load of the calendar page, which reaches about a year ahead.

- Live music nearly every evening: usually 21:00, ticketed concerts with visiting names at 18:00 to 20:00, some late ones at 23:00. `date` and `time` are when it starts, in Copenhagen time; the page gives no end.
- **The year is not on the page**: it is found from the weekday. An entry whose weekday fits no year near this one is counted in `unreadable`.
- **Prices** are the page's own: `priceText` as shown (`Free entry`, `130,-`), `priceDKK` the amount, `free` true for `Free entry`. Without a `ticketUrl` the entrance is paid at the door.
- `soldOut` is true only when the title says so. The calendar itself does not show a sold-out concert, its page (`url`) does: for one with a `ticketUrl`, tell the user to check there.
- `description` is the calendar's one line, or null. `--query` searches the title and that line.
- **Cancelled and postponed events** are left out unless you pass `--include-cancelled`; then `cancelled` is true on them.
- `complete: false` means something may be missing: `unreadable` counts entries that could not be read (say so instead of "no more"), the `--limit` cut the list, or the period takes in today or earlier (the calendar is of upcoming events, and may drop tonight's once it has begun).

## When it fails

A failure is `{"error": {"kind", "message", "next", ...}}` with a fixed exit code. Do what `next` says:

| Exit / case | kind | Do |
|---|---|---|
| `bin/mojo` missing | | Run `bash <this skill's folder>/install.sh` once (Git Bash on Windows), then retry |
| 1 | bug | Tell the user and offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 2 | input | Fix the flags (see `mojo help`) |
| 2, error lists accounts | input | Ask the user which account, then pass `--account <id>` on this and later calls |
| 3 | drift | Stop. Offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 4 | session | Run `mojo login`; the user signs in in the Chrome window; rerun the command (only skills with `login` exit 4) |
| 5 | network | Tell the user the site isn't responding, and stop |
| 5, error has `blocked` | network | Tell the user the site refused the request as automated traffic, and stop; do not retry to find out. Ask the user whether it happens every time; if so, offer a bug report with `cph-activities-feedback` (the site blocks the CLI). File only on a yes |
| 5, `blocked` is `sign-in-wall` | network | Tell the user the site showed its sign-in page instead, as it does to busy signed-out visitors, and stop; do not retry now or work around it. Try again in a few hours; offer a bug report only if it still happens after a day |
| The CLI can't do what the user asked | | Offer a feature request with `cph-activities-feedback` |
| The user asks whether it works, or a failure looks odd | | Run `mojo check` and report what it prints |

On Drift the site has changed away from what the CLI understands. Stop the task there. Answer only from what the CLI returns: never work around Drift with `curl`, raw API calls or the browser, because that answer would rest on a response nobody has checked.

## When NOT to use

- Buying tickets or booking a table: never. Give the user the `ticketUrl` or the `url`.
- Other jazz and blues venues: use `kultunaut event list`, `bartof event list`, `jernbanecafeen event list` or `billetto event search`.
- Anything the Commands table does not list: offer a feature request instead of improvising, except what the lines at the end of this list name, which the user always does on the site.
- Bulk scraping or automated polling of the site.
<!-- never:start -->
- Buying tickets, booking a table or sending anything to Mojo Blues Bar is the user's own, on the site. The CLI never sends `POST /*`; the user does it on the site.
- Buying tickets, booking a table or sending anything to Mojo Blues Bar is the user's own, on the site. The CLI never sends `PUT /*`; the user does it on the site.
- Buying tickets, booking a table or sending anything to Mojo Blues Bar is the user's own, on the site. The CLI never sends `PATCH /*`; the user does it on the site.
- Buying tickets, booking a table or sending anything to Mojo Blues Bar is the user's own, on the site. The CLI never sends `DELETE /*`; the user does it on the site.
- The site's Joomla sign-in and admin are not for this CLI. The CLI never sends `/administrator*`; the user does it on the site.
<!-- never:end -->
