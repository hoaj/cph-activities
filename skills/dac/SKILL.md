---
name: dac
description: "Use when the user asks for a guided tour (omvisning), an architecture talk, film or debate (AfterDAC, MorgenDAC), the family workshop or an exhibition opening at DAC, Dansk Arkitektur Center, the Danish Architecture Center in BLOX (Bryghuspladsen 10, Copenhagen K), or what is on there on a day, a weekend or in a period. Reads the centre's own calendar on dac.dk: each showing with start, end, price, sold out, the ticket link and the text. Read only."
---
<!-- version: 0.73.2 -->

# dac

- `bin/dac` (`bin/dac.exe` on Windows) in this skill's folder is a CLI for https://dac.dk; below, `dac` means that path. Every command prints exactly one JSON document on stdout; progress goes to stderr.
- Write commands (marked in the table) print a dry run without `--confirm`. Show the user the dry run and get an explicit yes before rerunning with `--confirm`.
- A Task that spans several logins or sites is never one command: chain commands from each CLI skill.
- Session, network and input failures are handled here. Only Drift, bugs (a bot block that keeps happening is one), and missing Tasks go to the `cph-activities-feedback` skill.

## Commands

<!-- commands:start -->
| Command | Flags | Does |
|---|---|---|
| `dac event list` | `[--from <from>]` first date an event is on, YYYY-MM-DD (default: today)<br>`[--to <to>]` last date an event is on, YYYY-MM-DD (default: the same as --from)<br>`[--query <query>]` words that must all be in the title, the category or the text (any case, accents ignored)<br>`[--include-cancelled]` also events whose title says they are cancelled or postponed<br>`[--limit <n>]` most events to return (default 40) | What is on at DAC, Dansk Arkitektur Center in BLOX (Bryghuspladsen 10, Copenhagen K), on a day or period, soonest first: guided tours in Danish and English, AfterDAC talks and films, MorgenDAC debates, the open family workshop and exhibition openings, each showing with start, end, price, ticket link and the event's text; not the exhibitions, nor what is for DAC Klub members only |
<!-- commands:end -->

Built-ins: `help` (commands, flags, exit codes as JSON; `<command> --help` prints one command's flags), `check [--op <name>] [--writes]`, `doctor`, `version`, and `login` when the site needs one. Global flags: `--account <id>`, `--confirm`.

Run the command the user's question needs. There is no setup step; recover only on failure.

## Reading the rows

Source: **Dansk Arkitektur Center** (https://dac.dk). Name it when you present a row, and give the row's `url`. One run reads the calendar page for the first week, one page for each day after it, and one page for each different event: ask for the period you need, not for months.

- **Each showing is a row.** An event that starts more than three times on a day is one row at its first start, with all the starts in the first line of `description`.
- `category` is the calendar's own: `Omvisning` (weekend tours, at 11 in English and 15 in Danish), `AfterDAC` (evening talks, films, tours with dinner), `MorgenDAC` (debates on Tuesday mornings), `Børn og familie` (the open workshop, where people come and go between `time` and `endTime`), `Event`.
- **Prices:** `priceDKK` is the adults' ticket. `Gratis (når entréen er betalt)` and `gratis at deltage med entrébillet` mean free *with a ticket to the exhibitions*: `free` is null, never say it is free. `free` is true only for what is open to all, such as MorgenDAC. An event that is sold out may show no price. Those under 18 enter DAC free.
- **Elsewhere:** a few events and the city walks are not at DAC: `venue` and `address` are then the place the page names; `address` is null when it gives none.
- **Left out:** what is for members of DAC Klub only (`Kun for medlemmer`), since a membership is no ticket; `Entré og aftensmad`, an entry to the exhibitions with dinner that is sold for most open evenings; and what is outside Københavns and Frederiksberg Kommune. The **exhibitions** are not rows: give https://dac.dk for those.
- `ticketUrl` is DAC's shop when the event has its own ticket; null otherwise. `soldOut` is true when no places are left.
- **Cancelled and postponed events** (by the title) are left out unless you pass `--include-cancelled`; then `cancelled` is true on them.
- `--query` searches the title, the category and the text.
- `complete: false` means something may be missing: `unreadable` counts events in the period that could not be read (say so instead of "no more"), the `--limit` cut the list, the period is longer than about six weeks, or it takes in today or earlier.

## When it fails

A failure is `{"error": {"kind", "message", "next", ...}}` with a fixed exit code. Do what `next` says:

| Exit / case | kind | Do |
|---|---|---|
| `bin/dac` missing | | Run `bash <this skill's folder>/install.sh` once (Git Bash on Windows), then retry |
| 1 | bug | Tell the user and offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 2 | input | Fix the flags (see `dac help`) |
| 2, error lists accounts | input | Ask the user which account, then pass `--account <id>` on this and later calls |
| 3 | drift | Stop. Offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 4 | session | Run `dac login`; the user signs in in the Chrome window; rerun the command (only skills with `login` exit 4) |
| 5 | network | Tell the user the site isn't responding, and stop |
| 5, error has `blocked` | network | Tell the user the site refused the request as automated traffic, and stop; do not retry to find out. Ask the user whether it happens every time; if so, offer a bug report with `cph-activities-feedback` (the site blocks the CLI). File only on a yes |
| 5, `blocked` is `sign-in-wall` | network | Tell the user the site showed its sign-in page instead, as it does to busy signed-out visitors, and stop; do not retry now or work around it. Try again in a few hours; offer a bug report only if it still happens after a day |
| The CLI can't do what the user asked | | Offer a feature request with `cph-activities-feedback` |
| The user asks whether it works, or a failure looks odd | | Run `dac check` and report what it prints |

On Drift the site has changed away from what the CLI understands. Stop the task there. Answer only from what the CLI returns: never work around Drift with `curl`, raw API calls or the browser, because that answer would rest on a response nobody has checked.

## When NOT to use

- Buying tickets or signing up: never. Give the user the `ticketUrl` or the `url`.
- DAC's exhibitions, café, shop or articles: the CLI reads only the calendar.
- Other museums: use `designmuseum event list`, `smk event list`, `nationalmuseet event list` or `kulturkbh event list`.
- Anything the Commands table does not list: offer a feature request instead of improvising, except what the lines at the end of this list name, which the user always does on the site.
- Bulk scraping or automated polling of the site.
<!-- never:start -->
- Buying tickets, signing up or sending anything to DAC is the user's own, on the site. The CLI never sends `POST /*`; the user does it on the site.
- Buying tickets, signing up or sending anything to DAC is the user's own, on the site. The CLI never sends `PUT /*`; the user does it on the site.
- Buying tickets, signing up or sending anything to DAC is the user's own, on the site. The CLI never sends `PATCH /*`; the user does it on the site.
- Buying tickets, signing up or sending anything to DAC is the user's own, on the site. The CLI never sends `DELETE /*`; the user does it on the site.
- The site's sign-in and admin are not for this CLI. The CLI never sends `/admin*`; the user does it on the site.
- The site's sign-in and admin are not for this CLI. The CLI never sends `/internal*`; the user does it on the site.
<!-- never:end -->
