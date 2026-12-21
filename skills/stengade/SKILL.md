---
name: stengade
description: "Use when the user asks for a concert, a club night or a DJ at Spillestedet Stengade (Stengade 18, Nørrebro, Copenhagen), the music venue with a bar, or what is on there on a day, a weekend or in a period: punk, metal, hardcore, rap, indie, the Vinterjazz nights and the free NATFEST DJ nights in the bar. Reads the venue's own programme on stengade.dk: start and end, whether entry is free, the venue's categories, and links to the event and its tickets. Read only."
---
<!-- version: 0.73.1 -->

# stengade

- `bin/stengade` (`bin/stengade.exe` on Windows) in this skill's folder is a CLI for https://www.stengade.dk; below, `stengade` means that path. Every command prints exactly one JSON document on stdout; progress goes to stderr.
- Write commands (marked in the table) print a dry run without `--confirm`. Show the user the dry run and get an explicit yes before rerunning with `--confirm`.
- A Task that spans several logins or sites is never one command: chain commands from each CLI skill.
- Session, network and input failures are handled here. Only Drift, bugs (a bot block that keeps happening is one), and missing Tasks go to the `cph-activities-feedback` skill.

## Commands

<!-- commands:start -->
| Command | Flags | Does |
|---|---|---|
| `stengade event list` | `[--from <from>]` first date an event starts on, YYYY-MM-DD (default: today)<br>`[--to <to>]` last date an event starts on, YYYY-MM-DD (default: the same as --from)<br>`[--query <query>]` words that must all be in the title, the categories or the text (any case, accents ignored)<br>`[--include-cancelled]` also events the programme marks as cancelled or postponed<br>`[--limit <n>]` most events to return (default 40) | Upcoming events at Spillestedet Stengade (Stengade 18, Nørrebro) on a day or period, soonest first: concerts (punk, metal, rap, indie, the Vinterjazz nights) and the free NATFEST DJ nights in its bar, with start, end, whether entry is free, the venue's categories and the ticket link |
<!-- commands:end -->

Built-ins: `help` (commands, flags, exit codes as JSON; `<command> --help` prints one command's flags), `check [--op <name>] [--writes]`, `doctor`, `version`, and `login` when the site needs one. Global flags: `--account <id>`, `--confirm`.

Run the command the user's question needs. There is no setup step; recover only on failure.

## Reading the rows

Source: **Spillestedet Stengade** (https://www.stengade.dk). Name it when you present a row, and always give the row's `url`. One run is one load of the front page, which holds the whole coming programme, usually months ahead.

- **A night past midnight stays on its start date.** `date` and `time` are when it starts and `endTime` when it ends, in Copenhagen time, so Friday 20:00 to 02:00 is Friday. `--from` and `--to` match the start date. A start at `23:59` (the Christmas night on 24 December) is most likely the venue's way of writing midnight.
- **Concerts and the bar's DJ nights.** A title with `NATFEST: DJ …` names the free DJ night in the bar after a concert; it is sometimes a row of its own, at about 23:30. `categories` are the venue's own words (`Concert`, `Club`, `DJ's`, `Release Party`, `Vinterjazz Festival`); a card may have none.
- **Prices:** the programme states no amounts. `free` is true, with `priceDKK` 0, when the card says `Free Entry` or `Gratis Adgang` (often after `//` in the title, which is left out of `title`). A card that only links its tickets is paid: `free` false, `priceDKK` null, and the price is on the ticket seller's page (`ticketUrl`, usually Billetto). A free entry with a condition keeps `free` null and its text in `priceText`.
- `ticketUrl` is the ticket seller's page. Give it to the user and **never fetch it**.
- `description` is what the card's short text says besides the Facebook and ticket links: usually null. The event's page (`url`) has the line-up and the bands' texts.
- `soldOut` is true, and `cancelled` too, only when the title says so; the word is left out of `title`. Null is unknown, not "tickets left". Cancelled and postponed events are left out unless you pass `--include-cancelled`.
- **Left out:** nights only for members or the venue's volunteers (hvaskerder lists only what is free or paid per time), and anything the venue holds outside Københavns and Frederiksberg Kommune.
- `--query` searches the title, the categories and the text.
- `complete: false` means something may be missing: `unreadable` counts cards in the period (or with no readable date) that could not be read (say so instead of "no more"), the `--limit` cut the list, or the period takes in today or earlier (an event moves to the past list once it is over).

## When it fails

A failure is `{"error": {"kind", "message", "next", ...}}` with a fixed exit code. Do what `next` says:

| Exit / case | kind | Do |
|---|---|---|
| `bin/stengade` missing | | Run `bash <this skill's folder>/install.sh` once (Git Bash on Windows), then retry |
| 1 | bug | Tell the user and offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 2 | input | Fix the flags (see `stengade help`) |
| 2, error lists accounts | input | Ask the user which account, then pass `--account <id>` on this and later calls |
| 3 | drift | Stop. Offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 4 | session | Run `stengade login`; the user signs in in the Chrome window; rerun the command (only skills with `login` exit 4) |
| 5 | network | Tell the user the site isn't responding, and stop |
| 5, error has `blocked` | network | Tell the user the site refused the request as automated traffic, and stop; do not retry to find out. Ask the user whether it happens every time; if so, offer a bug report with `cph-activities-feedback` (the site blocks the CLI). File only on a yes |
| 5, `blocked` is `sign-in-wall` | network | Tell the user the site showed its sign-in page instead, as it does to busy signed-out visitors, and stop; do not retry now or work around it. Try again in a few hours; offer a bug report only if it still happens after a day |
| The CLI can't do what the user asked | | Offer a feature request with `cph-activities-feedback` |
| The user asks whether it works, or a failure looks odd | | Run `stengade check` and report what it prints |

On Drift the site has changed away from what the CLI understands. Stop the task there. Answer only from what the CLI returns: never work around Drift with `curl`, raw API calls or the browser, because that answer would rest on a response nobody has checked.

## When NOT to use

- Buying tickets or signing up: never. Give the user `ticketUrl` or `url`.
- Other venues and clubs: use `billetto event search` and `kultunaut event list`.
- Fetching the site's JSON or iCal formats (`?format=json`, `?format=ical`) or the event pages one by one: robots.txt disallows those formats, and one load of the front page has the programme.
- Anything the Commands table does not list: offer a feature request instead of improvising, except what the lines at the end of this list name, which the user always does on the site.
- Bulk scraping or automated polling of the site.
<!-- never:start -->
- Buying tickets, signing up or sending anything to Stengade is the user's own, on the site. The CLI never sends `POST /*`; the user does it on the site.
- Buying tickets, signing up or sending anything to Stengade is the user's own, on the site. The CLI never sends `PUT /*`; the user does it on the site.
- Buying tickets, signing up or sending anything to Stengade is the user's own, on the site. The CLI never sends `PATCH /*`; the user does it on the site.
- Buying tickets, signing up or sending anything to Stengade is the user's own, on the site. The CLI never sends `DELETE /*`; the user does it on the site.
- Stengade's robots.txt disallows this part of the site. The CLI never sends `/api/*`; the user does it on the site.
- Stengade's robots.txt disallows this part of the site. The CLI never sends `/search*`; the user does it on the site.
- Stengade's robots.txt disallows this part of the site. The CLI never sends `/config*`; the user does it on the site.
- Stengade's robots.txt disallows this part of the site. The CLI never sends `/account*`; the user does it on the site.
- Stengade's robots.txt disallows this part of the site. The CLI never sends `/commerce/*`; the user does it on the site.
- Stengade's robots.txt disallows this part of the site. The CLI never sends `/static/*`; the user does it on the site.
<!-- never:end -->
