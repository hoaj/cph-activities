---
name: kammerateriet
description: "Use when the user asks what is on in Svendborg at the bars Kammerateriet (Frederiksø 16) or Bogholderiet (Frederiksø 2) on the harbour, on a day, a week or in a period: a quiz show, music bingo (musikbanko), DiscoBrunch, the Thursday dinner BearnaiseKlubben, a concert, a beer tasting (ølsmagning) or a tap takeover. Reads the bars' shared calendar on kammerateriet.dk: each event's title, day, start, bar and text, months ahead. Svendborg only. Read only."
---
<!-- version: 0.74.5 -->

# kammerateriet

- `bin/kammerateriet` (`bin/kammerateriet.exe` on Windows) in this skill's folder is a CLI for https://kammerateriet.dk; below, `kammerateriet` means that path. Every command prints exactly one JSON document on stdout; progress goes to stderr.
- Write commands (marked in the table) print a dry run without `--confirm`. Show the user the dry run and get an explicit yes before rerunning with `--confirm`.
- A Task that spans several logins or sites is never one command: chain commands from each CLI skill.
- Session, network and input failures are handled here. Only Drift, bugs (a bot block that keeps happening is one), and missing Tasks go to the `hvaskerder-feedback` skill.

## Commands

<!-- commands:start -->
| Command | Flags | Does |
|---|---|---|
| `kammerateriet event list` | `[--from <from>]` first date an event is on, YYYY-MM-DD (default: today)<br>`[--to <to>]` last date an event is on, YYYY-MM-DD (default: the same as --from)<br>`[--include-cancelled]` also events whose title says they are cancelled or postponed<br>`[--limit <n>]` most events to return (default 40) | What is on at the bars Kammerateriet and Bogholderiet in Svendborg's harbour on a day or period, soonest first: quiz shows, music bingo (musikbanko), DiscoBrunch, the Thursday dinner BearnaiseKlubben, concerts, beer tastings and tap takeovers, and the festivals on Sydfyn the bars announce, each with its start, bar and text |
<!-- commands:end -->

Built-ins: `help` (commands, flags, exit codes as JSON; `<command> --help` prints one command's flags), `check [--op <name>] [--writes]`, `doctor`, `version`, and `login` when the site needs one. Global flags: `--account <id>`, `--confirm`.

Run the command the user's question needs. There is no setup step; recover only on failure.

## Reading the rows

Source: **Kammerateriet and Bogholderiet** (https://kammerateriet.dk/kalender/), one calendar for two bars on Frederiksø in Svendborg's harbour. Name the bar when you present a row, and always give the row's `url`. One run is one load of the calendar page.

- **Every month:** BearnaiseKlubben most Thursdays at 18 (a dinner at long tables, not a club one joins: anyone books a seat), DiscoBrunch on the first Saturday, Finn Teddys Musikbanko on a Saturday, Kammerateriets Quiz Show on the last Friday. Beer tastings, tap takeovers and now and then a quiz are at Bogholderiet.
- `date` and `time` are the calendar's start in Copenhagen time. At Kammerateriet it is often when the doors open: `description` says when the quiz, the bingo or the concert begins. `time` is null when the calendar gives none. It gives no end: `endTime` is always null.
- `venue` and `address` are the bar's. The calendar also has a few festivals elsewhere in Svendborg Kommune (Dansktopfestivalen, Skarøfestivalen, Svendborg Havnefest), each only on its first day: the text says how long it lasts. Their `venue` or `address` is null when the calendar does not give it. A place outside the municipality is left out.
- **Prices:** `free` is true (with `priceDKK` 0) only when the text plainly says that taking part is free («Det er gratis at deltage»). Else `priceDKK`, `free` and `priceText` are null: read the price in `description`, or say that it is not stated. Never "free".
- `ageFrom` is the age the text asks for («Du skal være mindst 25 år»), null when it names none.
- **Seats:** the user books a table with "Book bord" at the event in the calendar (`url`), where the event has it. `ticketUrl` is the ticket seller's page when the text links to one, else null.
- `url` opens the calendar at the event's date: an event has no page of its own there. `id` is the number of its Facebook event (`https://www.facebook.com/events/<id>/`).
- `soldOut` is true when the title says so; the word is left out of `title`. The calendar's booking form, which knows the free seats, is not read.
- **Cancelled and postponed events** are left out unless you pass `--include-cancelled`; then `cancelled` is true on them.
- What a title or a text says is only for members or for a private party is left out.
- `complete: false` means something may be missing: `unreadable` counts events in the period (or with no readable date) that could not be read, the `--limit` cut the list, the calendar has no event at all, or the period takes in today or earlier (the calendar is of upcoming events, and may drop tonight's once it has begun).

## When it fails

A failure is `{"error": {"kind", "message", "next", ...}}` with a fixed exit code. Do what `next` says:

| Exit / case | kind | Do |
|---|---|---|
| `bin/kammerateriet` missing | | Run `bash <this skill's folder>/install.sh` once (Git Bash on Windows), then retry |
| 1 | bug | Tell the user and offer to file it with `hvaskerder-feedback`, passing the envelope. File only on a yes |
| 2 | input | Fix the flags (see `kammerateriet help`) |
| 2, error lists accounts | input | Ask the user which account, then pass `--account <id>` on this and later calls |
| 3 | drift | Stop. Offer to file it with `hvaskerder-feedback`, passing the envelope. File only on a yes |
| 4 | session | Run `kammerateriet login`; the user signs in in the Chrome window; rerun the command (only skills with `login` exit 4) |
| 5 | network | Tell the user the site isn't responding, and stop |
| 5, error has `blocked` | network | Tell the user the site refused the request as automated traffic, and stop; do not retry to find out. Ask the user whether it happens every time; if so, offer a bug report with `hvaskerder-feedback` (the site blocks the CLI). File only on a yes |
| 5, `blocked` is `sign-in-wall` | network | Tell the user the site showed its sign-in page instead, as it does to busy signed-out visitors, and stop; do not retry now or work around it. Try again in a few hours; offer a bug report only if it still happens after a day |
| The CLI can't do what the user asked | | Offer a feature request with `hvaskerder-feedback` |
| The user asks whether it works, or a failure looks odd | | Run `kammerateriet check` and report what it prints |

On Drift the site has changed away from what the CLI understands. Stop the task there. Answer only from what the CLI returns: never work around Drift with `curl`, raw API calls or the browser, because that answer would rest on a response nobody has checked.

## When NOT to use

- Booking a table, a gift card or a private party: never. Give the user the row's `url`, where they book themselves.
- The bars on an ordinary evening (opening hours, the menu, the dance bar): the CLI reads only the calendar.
- Anything else in Svendborg: use `kultunaut event list --city svendborg` or `billetto event search --city svendborg`.
- Anything the Commands table does not list: offer a feature request instead of improvising, except what the lines at the end of this list name, which the user always does on the site.
- Bulk scraping or automated polling of the site.
<!-- never:start -->
- Booking a table, buying a gift card or sending anything to Kammerateriet is the user's own, on the site. The CLI never sends `POST /*`; the user does it on the site.
- Booking a table, buying a gift card or sending anything to Kammerateriet is the user's own, on the site. The CLI never sends `PUT /*`; the user does it on the site.
- Booking a table, buying a gift card or sending anything to Kammerateriet is the user's own, on the site. The CLI never sends `PATCH /*`; the user does it on the site.
- Booking a table, buying a gift card or sending anything to Kammerateriet is the user's own, on the site. The CLI never sends `DELETE /*`; the user does it on the site.
- The site's WordPress sign-in and admin are not for this CLI. The CLI never sends `/wp-admin*`; the user does it on the site.
- The site's WordPress sign-in and admin are not for this CLI. The CLI never sends `/wp-login.php*`; the user does it on the site.
- The site's WordPress sign-in and admin are not for this CLI. The CLI never sends `/xmlrpc.php*`; the user does it on the site.
<!-- never:end -->
