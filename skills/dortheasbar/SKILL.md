---
name: dortheasbar
description: "Use when the user asks for a quiz (popquiz, musikquiz), banko, speed dating, the book club, a crafts night or another event at Dorthea's Bar, the neighbourhood bar on Utterslev Torv in Copenhagen NV (Nordvest), or what is on there on a day, a weekend or in a period. Reads the bar's own ticket shop on pretix (billetter.dortheasbar.dk): each event with start, end, ticket price, whether it is sold out, and the ticket link. Read only."
---
<!-- version: 0.73.1 -->

# dortheasbar

- `bin/dortheasbar` (`bin/dortheasbar.exe` on Windows) in this skill's folder is a CLI for https://billetter.dortheasbar.dk; below, `dortheasbar` means that path. Every command prints exactly one JSON document on stdout; progress goes to stderr.
- Write commands (marked in the table) print a dry run without `--confirm`. Show the user the dry run and get an explicit yes before rerunning with `--confirm`.
- A Task that spans several logins or sites is never one command: chain commands from each CLI skill.
- Session, network and input failures are handled here. Only Drift, bugs (a bot block that keeps happening is one), and missing Tasks go to the `cph-activities-feedback` skill.

## Commands

<!-- commands:start -->
| Command | Flags | Does |
|---|---|---|
| `dortheasbar event list` | `[--from <from>]` first date an event is on, YYYY-MM-DD (default: today)<br>`[--to <to>]` last date an event is on, YYYY-MM-DD (default: the same as --from; at most 3 calendar months in all)<br>`[--query <query>]` words that must all be in the title (any case, accents ignored)<br>`[--include-cancelled]` also events the bar marks as cancelled or postponed<br>`[--limit <n>]` most events to return (default 40) | What is on at Dorthea's Bar (Utterslev Torv 6, Copenhagen NV) on a day or period, soonest first, from its pretix ticket shop: pop and music quizzes, banko, speed dating, the book club, crafts nights and markets on the square, each with start, end, ticket price, whether it is sold out, and the ticket link |
<!-- commands:end -->

Built-ins: `help` (commands, flags, exit codes as JSON; `<command> --help` prints one command's flags), `check [--op <name>] [--writes]`, `doctor`, `version`, and `login` when the site needs one. Global flags: `--account <id>`, `--confirm`.

Run the command the user's question needs. There is no setup step; recover only on failure.

## Reading the rows

Source: **Dorthea's Bar** (https://billetter.dortheasbar.dk, the bar's pretix ticket shop). Name it when you present a row, and give the row's `url`. One run is one request per calendar month of the period, then one per event shown, for its price and text: ask for the days the user means, not a season (at most 3 months).

- The bar is at Utterslev Torv 6, 2400 København NV, and holds about two events a week: quizzes, banko, speed dating, the book club with Møllegades Boghandel, crafts nights, and stalls on the square in December. Only what has a ticket or sign-up in the shop is listed: an evening that is just the bar being open is not.
- **Each event is a row**, with `time` and `endTime` in Copenhagen time; two starts on one day are two rows.
- **Prices:** `priceDKK` is the ticket's price (a quiz ticket is often for the whole team: the text says). Several prices give `priceDKK` null and the range in `priceText`. `free` is true only when every ticket is free to anyone (a free sign-up). Tickets for members are left out of the price.
- `soldOut` is true when the shop says sold out, or offers only its waiting list; the `url` is where to join it.
- `cancelled` is true only when the title says so; the word is left out of `title`. Cancelled and postponed events are left out unless you pass `--include-cancelled`.
- **Left out:** events for members only (hvaskerder shows only what anyone can pay for per time), and any held outside Københavns and Frederiksberg Kommune.
- `description` is the event's own text from the shop.
- `--query` searches the title only.
- `complete: false` means something may be missing: `unreadable` counts events in the period that could not be read (say so instead of "no more"), the `--limit` cut the list, or the period takes in today or earlier (the shop may take an event off once it has begun).

## When it fails

A failure is `{"error": {"kind", "message", "next", ...}}` with a fixed exit code. Do what `next` says:

| Exit / case | kind | Do |
|---|---|---|
| `bin/dortheasbar` missing | | Run `bash <this skill's folder>/install.sh` once (Git Bash on Windows), then retry |
| 1 | bug | Tell the user and offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 2 | input | Fix the flags (see `dortheasbar help`) |
| 2, error lists accounts | input | Ask the user which account, then pass `--account <id>` on this and later calls |
| 3 | drift | Stop. Offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 4 | session | Run `dortheasbar login`; the user signs in in the Chrome window; rerun the command (only skills with `login` exit 4) |
| 5 | network | Tell the user the site isn't responding, and stop |
| 5, error has `blocked` | network | Tell the user the site refused the request as automated traffic, and stop; do not retry to find out. Ask the user whether it happens every time; if so, offer a bug report with `cph-activities-feedback` (the site blocks the CLI). File only on a yes |
| 5, `blocked` is `sign-in-wall` | network | Tell the user the site showed its sign-in page instead, as it does to busy signed-out visitors, and stop; do not retry now or work around it. Try again in a few hours; offer a bug report only if it still happens after a day |
| The CLI can't do what the user asked | | Offer a feature request with `cph-activities-feedback` |
| The user asks whether it works, or a failure looks odd | | Run `dortheasbar check` and report what it prints |

On Drift the site has changed away from what the CLI understands. Stop the task there. Answer only from what the CLI returns: never work around Drift with `curl`, raw API calls or the browser, because that answer would rest on a response nobody has checked.

## When NOT to use

- Buying tickets or joining a waiting list: never. Give the user the `url`.
- What the bar serves, its opening hours or a table booking: the CLI reads only the ticket shop. Give https://dortheasbar.dk.
- Other bars and quiz nights in Copenhagen: use `kultunaut event list`, `kulturkbh event list` or `billetto event search`.
- Anything the Commands table does not list: offer a feature request instead of improvising, except what the lines at the end of this list name, which the user always does on the site.
- Bulk scraping or automated polling of the site.
<!-- never:start -->
- Buying tickets, joining a waiting list or sending anything to Dorthea's Bar is the user's own, on the site. The CLI never sends `POST /*`; the user does it on the site.
- Buying tickets, joining a waiting list or sending anything to Dorthea's Bar is the user's own, on the site. The CLI never sends `PUT /*`; the user does it on the site.
- Buying tickets, joining a waiting list or sending anything to Dorthea's Bar is the user's own, on the site. The CLI never sends `PATCH /*`; the user does it on the site.
- Buying tickets, joining a waiting list or sending anything to Dorthea's Bar is the user's own, on the site. The CLI never sends `DELETE /*`; the user does it on the site.
- pretix's robots.txt disallows it. The CLI never sends `/*/cart/*`; the user does it on the site.
- pretix's robots.txt disallows it. The CLI never sends `/*/checkout/*`; the user does it on the site.
- pretix's robots.txt disallows it. The CLI never sends `/*/order/*`; the user does it on the site.
- pretix's robots.txt disallows it. The CLI never sends `/control/*`; the user does it on the site.
- pretix's robots.txt disallows it. The CLI never sends `/api/*`; the user does it on the site.
<!-- never:end -->
