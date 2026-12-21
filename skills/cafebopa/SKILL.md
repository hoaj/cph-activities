---
name: cafebopa
description: "Use when the user asks for a DJ night, a live band or another evening at Café Bopa, the bistro bar on Bopa Plads (Løgstørgade 8, Østerbro), or what is on there on a day, a weekend or in a period. Reads the events page on the café's own site, cafebopa.dk: each evening the café names, with its DJ or band, the genres, start and end. Read only."
---
<!-- version: 0.73.2 -->

# cafebopa

- `bin/cafebopa` (`bin/cafebopa.exe` on Windows) in this skill's folder is a CLI for https://www.cafebopa.dk; below, `cafebopa` means that path. Every command prints exactly one JSON document on stdout; progress goes to stderr.
- Write commands (marked in the table) print a dry run without `--confirm`. Show the user the dry run and get an explicit yes before rerunning with `--confirm`.
- A Task that spans several logins or sites is never one command: chain commands from each CLI skill.
- Session, network and input failures are handled here. Only Drift, bugs (a bot block that keeps happening is one), and missing Tasks go to the `cph-activities-feedback` skill.

## Commands

<!-- commands:start -->
| Command | Flags | Does |
|---|---|---|
| `cafebopa event list` | `[--from <from>]` first date an event is on, YYYY-MM-DD (default: today)<br>`[--to <to>]` last date an event is on, YYYY-MM-DD (default: the same as --from)<br>`[--query <query>]` words that must all be in the name, the card's title or the text (any case, accents ignored)<br>`[--include-cancelled]` also events the page marks as cancelled or postponed<br>`[--limit <n>]` most events to return (default 40) | Named events at Café Bopa, the bistro bar on Bopa Plads (Løgstørgade 8, Østerbro), on a day or period, soonest first: the DJ nights the café names with their genres, its live bands and its own evenings such as New Year's Eve, with start and end |
<!-- commands:end -->

Built-ins: `help` (commands, flags, exit codes as JSON; `<command> --help` prints one command's flags), `check [--op <name>] [--writes]`, `doctor`, `version`, and `login` when the site needs one. Global flags: `--account <id>`, `--confirm`.

Run the command the user's question needs. There is no setup step; recover only on failure.

## Reading the rows

Source: **Café Bopa** (https://www.cafebopa.dk/events). Name it when you present a row, and give the row's `url`. One run is one request for the events page, which the café edits by hand: it names the coming weeks' DJs and its own evenings, rarely further ahead.

- **Each named evening is a row.** A card's programme ("Fredag 18. december – DJ Ddal – House / Disko / Groove") gives a row per line: `title` is the DJ or the band, `description` the genres, the hours those of the card ("Kl 22 - 03", `endTime` after midnight) unless the line has its own. A card with no programme is a row when it names one day (New Year's Eve, a band night).
- **No row for what the page names only in general**, such as "DJ's fredag og lørdag" over a period: those weekends without a named DJ are not in the list. The café has DJs most Fridays and Saturdays from 22; say so when the user asks for such a night that has no row, and give https://www.cafebopa.dk/events.
- **No row for a line that names nobody or nothing on**: "DJ", "DJ TBA", "annonceres senere", "Lukket", "Ingen DJ", "Privat fest".
- **Years and dates:** the page writes no year; the weekday it gives picks it. A line whose weekday fits no nearby year, or fits only another year than the nearest (the café's slip), counts in `unreadable`, and so does a programme line with its day in another form ("Lør. 19. dec", "19/12").
- **Prices:** the page seldom gives one. `priceDKK` and `free` are null unless a card says `Entré 50 kr.` or `Gratis entré`; never call a night free without that. The New Year's Eve dinner's price is on https://www.cafebopa.dk/nytaar.
- `ticketUrl` is null: a table is booked on the site, which the user does.
- **Only what is open to all.** Evenings for members only, or the café closed for a private party, are left out.
- `soldOut` is true, and `cancelled` too, only when the line says so; the word is left out of `title`. Cancelled and postponed evenings are left out unless you pass `--include-cancelled`.
- `--query` searches the name, the card's title and the genres.
- `complete: false` means something may be missing: `unreadable` counts lines or cards in the period (or with no readable date) that could not be read (say so instead of "no more"), the `--limit` cut the list, or the period takes in today or earlier (the café may take tonight's DJ off once the night has begun).

## When it fails

A failure is `{"error": {"kind", "message", "next", ...}}` with a fixed exit code. Do what `next` says:

| Exit / case | kind | Do |
|---|---|---|
| `bin/cafebopa` missing | | Run `bash <this skill's folder>/install.sh` once (Git Bash on Windows), then retry |
| 1 | bug | Tell the user and offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 2 | input | Fix the flags (see `cafebopa help`) |
| 2, error lists accounts | input | Ask the user which account, then pass `--account <id>` on this and later calls |
| 3 | drift | Stop. Offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 4 | session | Run `cafebopa login`; the user signs in in the Chrome window; rerun the command (only skills with `login` exit 4) |
| 5 | network | Tell the user the site isn't responding, and stop |
| 5, error has `blocked` | network | Tell the user the site refused the request as automated traffic, and stop; do not retry to find out. Ask the user whether it happens every time; if so, offer a bug report with `cph-activities-feedback` (the site blocks the CLI). File only on a yes |
| 5, `blocked` is `sign-in-wall` | network | Tell the user the site showed its sign-in page instead, as it does to busy signed-out visitors, and stop; do not retry now or work around it. Try again in a few hours; offer a bug report only if it still happens after a day |
| The CLI can't do what the user asked | | Offer a feature request with `cph-activities-feedback` |
| The user asks whether it works, or a failure looks odd | | Run `cafebopa check` and report what it prints |

On Drift the site has changed away from what the CLI understands. Stop the task there. Answer only from what the CLI returns: never work around Drift with `curl`, raw API calls or the browser, because that answer would rest on a response nobody has checked.

## When NOT to use

- Booking a table, the New Year's dinner or a party: never. Give the user the `url`.
- The menu, the opening hours or the café's brunch: the CLI reads only the events page.
- Other bars and live music: use `mojo event list`, `jernbanecafeen event list`, `bartof event list` or `kultunaut event list`.
- Anything the Commands table does not list: offer a feature request instead of improvising, except what the lines at the end of this list name, which the user always does on the site.
- Bulk scraping or automated polling of the site.
<!-- never:start -->
- Booking a table or sending anything to Café Bopa is the user's own, on the site. The CLI never sends `POST /*`; the user does it on the site.
- Booking a table or sending anything to Café Bopa is the user's own, on the site. The CLI never sends `PUT /*`; the user does it on the site.
- Booking a table or sending anything to Café Bopa is the user's own, on the site. The CLI never sends `PATCH /*`; the user does it on the site.
- Booking a table or sending anything to Café Bopa is the user's own, on the site. The CLI never sends `DELETE /*`; the user does it on the site.
<!-- never:end -->
