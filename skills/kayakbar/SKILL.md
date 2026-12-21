---
name: kayakbar
description: "Use when the user asks what is on at Kayak Bar, the harbour bar under Knippelsbro (Børskaj 12, Copenhagen K): a DJ night, a concert (its jazz-festival concerts in February), music bingo, the TINY DISCO pop-up bar on Thursdays, Burger & Brætspil on Wednesdays or Lucia i Kayak, or what is on there on a day, a weekend or in a period. Reads the bar's own events list on kayakbar.dk: each event with its start, price and ticket link when the bar gives them. Read only."
---
<!-- version: 0.73.0 -->

# kayakbar

- `bin/kayakbar` (`bin/kayakbar.exe` on Windows) in this skill's folder is a CLI for https://kayakbar.dk; below, `kayakbar` means that path. Every command prints exactly one JSON document on stdout; progress goes to stderr.
- Write commands (marked in the table) print a dry run without `--confirm`. Show the user the dry run and get an explicit yes before rerunning with `--confirm`.
- A Task that spans several logins or sites is never one command: chain commands from each CLI skill.
- Session, network and input failures are handled here. Only Drift, bugs (a bot block that keeps happening is one), and missing Tasks go to the `cph-activities-feedback` skill.

## Commands

<!-- commands:start -->
| Command | Flags | Does |
|---|---|---|
| `kayakbar event list` | `[--from <from>]` first date an event is on, YYYY-MM-DD (default: today)<br>`[--to <to>]` last date an event is on, YYYY-MM-DD (default: the same as --from)<br>`[--query <query>]` words that must all be in the title or the text (any case, accents ignored)<br>`[--include-cancelled]` also events the bar marks as cancelled or postponed<br>`[--limit <n>]` most events to return (default 40) | What is on at Kayak Bar, the harbour bar under Knippelsbro (Børskaj 12, Copenhagen K), on a day or period, soonest first: DJ nights, concerts, music bingo, the TINY DISCO pop-up bar on Thursdays, board games on Wednesdays and the yearly Lucia i Kayak, each with its start, price and ticket link when the bar gives them |
<!-- commands:end -->

Built-ins: `help` (commands, flags, exit codes as JSON; `<command> --help` prints one command's flags), `check [--op <name>] [--writes]`, `doctor`, `version`, and `login` when the site needs one. Global flags: `--account <id>`, `--confirm`.

Run the command the user's question needs. There is no setup step; recover only on failure.

## Reading the rows

Source: **Kayak Bar** (https://kayakbar.dk/events/). Name it when you present a row, and give the row's `url`, the event's own page there. One run is one request for the bar's list of events, which holds every event the bar has put up, often months ahead and with gaps of weeks between them (in winter it may have nothing for a month).

- **Each event is a row**, at the bar itself: `venue` is always Kayak Bar, `address` Børskaj 12, 1221 København K. `time` is the start in Copenhagen time; the bar gives no end (`endTime` is null; the `description` sometimes says when it ends).
- **Prices:** `priceDKK` is the bar's price in kroner, and `priceText` the text's `Pris:` line as the bar writes it (`100,- (80,- for studerende)`; tickets usually sold at the door). An event with no price (most DJ nights, TINY DISCO, Burger & Brætspil) has `free: null`: the site does not say whether it is free, so never call it free. `free` is true only for a `Pris: Gratis` with no condition.
- `ticketUrl` is the link the text gives under "Køb billet" / "Get your tickets" (Billetto, Tikkio, the band's own site); null otherwise. A table or food booking (Lucia i Kayak's "Book din mad") is no ticket.
- `description` is the event's whole text on one line: doors, start and price for a concert, the programme for Lucia i Kayak.
- `soldOut` is true, and `cancelled` too, only when the title says so; the word is left out of `title`. Cancelled and postponed events are left out unless you pass `--include-cancelled`.
- Events only for members (the text says "kun for medlemmer", "members only" or it is a "medlemsaften") are left out: hvaskerder lists only what anyone can go to, free or paid per time. A member discount is fine.
- `--query` searches the title and the text.
- `complete: false` means something may be missing: `unreadable` counts events in the period (or with no readable start) that could not be read (say so instead of "no more"), the list came back full (100 events) so more may exist, the `--limit` cut the list, or the period takes in today or earlier (the bar may take an event down once it is over).

## When it fails

A failure is `{"error": {"kind", "message", "next", ...}}` with a fixed exit code. Do what `next` says:

| Exit / case | kind | Do |
|---|---|---|
| `bin/kayakbar` missing | | Run `bash <this skill's folder>/install.sh` once (Git Bash on Windows), then retry |
| 1 | bug | Tell the user and offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 2 | input | Fix the flags (see `kayakbar help`) |
| 2, error lists accounts | input | Ask the user which account, then pass `--account <id>` on this and later calls |
| 3 | drift | Stop. Offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 4 | session | Run `kayakbar login`; the user signs in in the Chrome window; rerun the command (only skills with `login` exit 4) |
| 5 | network | Tell the user the site isn't responding, and stop |
| 5, error has `blocked` | network | Tell the user the site refused the request as automated traffic, and stop; do not retry to find out. Ask the user whether it happens every time; if so, offer a bug report with `cph-activities-feedback` (the site blocks the CLI). File only on a yes |
| 5, `blocked` is `sign-in-wall` | network | Tell the user the site showed its sign-in page instead, as it does to busy signed-out visitors, and stop; do not retry now or work around it. Try again in a few hours; offer a bug report only if it still happens after a day |
| The CLI can't do what the user asked | | Offer a feature request with `cph-activities-feedback` |
| The user asks whether it works, or a failure looks odd | | Run `kayakbar check` and report what it prints |

On Drift the site has changed away from what the CLI understands. Stop the task there. Answer only from what the CLI returns: never work around Drift with `curl`, raw API calls or the browser, because that answer would rest on a response nobody has checked.

## When NOT to use

- Booking a table or food, or buying tickets: never. Give the user the `ticketUrl` or the `url`.
- The bar's opening hours, menu or private parties: the CLI reads only the events list.
- What Kayak Bar posts only on Facebook or Instagram (@tiny.disco.cph announces each Thursday's programme there): the CLI does not read those; `facebook event list` reads the page kayakbarcph's events tab when the user asks for it.
- Other bars and venues: use `kulturkbh event list`, `kultunaut event list` or `billetto event list`.
- Anything the Commands table does not list: offer a feature request instead of improvising, except what the lines at the end of this list name, which the user always does on the site.
- Bulk scraping or automated polling of the site.
<!-- never:start -->
- Booking a table, buying tickets or sending anything to Kayak Bar is the user's own, on the site. The CLI never sends `POST /*`; the user does it on the site.
- Booking a table, buying tickets or sending anything to Kayak Bar is the user's own, on the site. The CLI never sends `PUT /*`; the user does it on the site.
- Booking a table, buying tickets or sending anything to Kayak Bar is the user's own, on the site. The CLI never sends `PATCH /*`; the user does it on the site.
- Booking a table, buying tickets or sending anything to Kayak Bar is the user's own, on the site. The CLI never sends `DELETE /*`; the user does it on the site.
- The site's WordPress sign-in and admin are not for this CLI. The CLI never sends `/wp-admin*`; the user does it on the site.
- The site's WordPress sign-in and admin are not for this CLI. The CLI never sends `/wp-login.php*`; the user does it on the site.
- The site's WordPress sign-in and admin are not for this CLI. The CLI never sends `/xmlrpc.php*`; the user does it on the site.
<!-- never:end -->
