---
name: sundbryg
description: "Use when the user asks what is on in Svendborg at the brewery Svendborgsund Bryghus (Sundbryg, Nyborgvej 4D) or its Tasting Room, on a day, a week or in a period: an after-work concert (fyraftenskoncert, Fredagsrock), music bingo (musikbingo), a comedy night, a live show or the brewery's beer festival (Svendborgsund Ølfestival). Reads the events page on sundbryg.dk: each event's title, day, start, price, text and ticket link, months ahead. Svendborg only. Read only."
---
<!-- version: 0.74.5 -->

# sundbryg

- `bin/sundbryg` (`bin/sundbryg.exe` on Windows) in this skill's folder is a CLI for https://sundbryg.dk; below, `sundbryg` means that path. Every command prints exactly one JSON document on stdout; progress goes to stderr.
- Write commands (marked in the table) print a dry run without `--confirm`. Show the user the dry run and get an explicit yes before rerunning with `--confirm`.
- A Task that spans several logins or sites is never one command: chain commands from each CLI skill.
- Session, network and input failures are handled here. Only Drift, bugs (a bot block that keeps happening is one), and missing Tasks go to the `hvaskerder-feedback` skill.

## Commands

<!-- commands:start -->
| Command | Flags | Does |
|---|---|---|
| `sundbryg event list` | `[--from <from>]` first date an event is on, YYYY-MM-DD (default: today)<br>`[--to <to>]` last date an event is on, YYYY-MM-DD (default: the same as --from)<br>`[--include-cancelled]` also events whose title says they are cancelled or postponed<br>`[--limit <n>]` most events to return (default 40) | What is on at the brewery Svendborgsund Bryghus (Nyborgvej 4D, Svendborg) and its Tasting Room on a day or period, soonest first: after-work concerts (fyraftenskoncert, Fredagsrock), music bingo, comedy nights, live shows and the yearly beer festival, each with its start, price, text and ticket link |
<!-- commands:end -->

Built-ins: `help` (commands, flags, exit codes as JSON; `<command> --help` prints one command's flags), `check [--op <name>] [--writes]`, `doctor`, `version`, and `login` when the site needs one. Global flags: `--account <id>`, `--confirm`.

Run the command the user's question needs. There is no setup step; recover only on failure.

## Reading the rows

Source: **Svendborgsund Bryghus** (https://sundbryg.dk/events/), a brewery with a bar and a small stage, the Tasting Room. Name it when you present a row, and always give the row's `url`. One run is one load of the events page.

- **What there is:** a few events a month: a concert after work on a Friday at 17, music bingo, a comedy night, now and then a bigger concert or show with tickets, and the beer festival in October.
- `date` and `time` are the page's start in Copenhagen time. `time` is null when the page gives none (it then shows 0:00). It gives no end: `endTime` is always null.
- `venue` and `address` are always the brewery's: the page is of what happens there.
- **Prices:** `priceText` is what the page shows on the event: `free` is true (with `priceDKK` 0) for «Fri entré», else `priceDKK` is the amount. «Fra 399 kr.» is the cheapest ticket. All three are null when the event shows no price: say that it is not stated, never "free". A price without a ticket link is paid there: the text says how.
- `ticketUrl` is the ticket seller's page (Eventbilletten), null when the event has none.
- `description` is the event's whole text, one paragraph per line: food to order ahead, who plays.
- `url` opens the events page at the event: it has no page of its own.
- `soldOut` is true when the title says so; the word is left out of `title`. The ticket seller, who knows the free seats, is not read.
- **Cancelled and postponed events** are left out unless you pass `--include-cancelled`; then `cancelled` is true on them.
- A private party in the title is left out.
- `complete: false` means something may be missing: `unreadable` counts events in the period (or with no readable date) that could not be read, the `--limit` cut the list, the page has no event at all, or the period takes in today or earlier (the page is of upcoming events, and may drop tonight's once it has begun).

## When it fails

A failure is `{"error": {"kind", "message", "next", ...}}` with a fixed exit code. Do what `next` says:

| Exit / case | kind | Do |
|---|---|---|
| `bin/sundbryg` missing | | Run `bash <this skill's folder>/install.sh` once (Git Bash on Windows), then retry |
| 1 | bug | Tell the user and offer to file it with `hvaskerder-feedback`, passing the envelope. File only on a yes |
| 2 | input | Fix the flags (see `sundbryg help`) |
| 2, error lists accounts | input | Ask the user which account, then pass `--account <id>` on this and later calls |
| 3 | drift | Stop. Offer to file it with `hvaskerder-feedback`, passing the envelope. File only on a yes |
| 4 | session | Run `sundbryg login`; the user signs in in the Chrome window; rerun the command (only skills with `login` exit 4) |
| 5 | network | Tell the user the site isn't responding, and stop |
| 5, error has `blocked` | network | Tell the user the site refused the request as automated traffic, and stop; do not retry to find out. Ask the user whether it happens every time; if so, offer a bug report with `hvaskerder-feedback` (the site blocks the CLI). File only on a yes |
| 5, `blocked` is `sign-in-wall` | network | Tell the user the site showed its sign-in page instead, as it does to busy signed-out visitors, and stop; do not retry now or work around it. Try again in a few hours; offer a bug report only if it still happens after a day |
| The CLI can't do what the user asked | | Offer a feature request with `hvaskerder-feedback` |
| The user asks whether it works, or a failure looks odd | | Run `sundbryg check` and report what it prints |

On Drift the site has changed away from what the CLI understands. Stop the task there. Answer only from what the CLI returns: never work around Drift with `curl`, raw API calls or the browser, because that answer would rest on a response nobody has checked.

## When NOT to use

- Buying a ticket or beer, or booking a tasting, a tour or a party: never. Give the user the row's `url` or `ticketUrl`, where they do it themselves.
- The brewery's opening hours, beers, tours and tastings by appointment: the CLI reads only the events page.
- Anything else in Svendborg: use `kammerateriet event list` or `kultunaut event list --city svendborg`.
- Anything the Commands table does not list: offer a feature request instead of improvising, except what the lines at the end of this list name, which the user always does on the site.
- Bulk scraping or automated polling of the site.
<!-- never:start -->
- Buying a ticket or beer or sending anything to Svendborgsund Bryghus is the user's own, on the site. The CLI never sends `POST /*`; the user does it on the site.
- Buying a ticket or beer or sending anything to Svendborgsund Bryghus is the user's own, on the site. The CLI never sends `PUT /*`; the user does it on the site.
- Buying a ticket or beer or sending anything to Svendborgsund Bryghus is the user's own, on the site. The CLI never sends `PATCH /*`; the user does it on the site.
- Buying a ticket or beer or sending anything to Svendborgsund Bryghus is the user's own, on the site. The CLI never sends `DELETE /*`; the user does it on the site.
- The site's WordPress sign-in and admin are not for this CLI. The CLI never sends `/wp-admin*`; the user does it on the site.
- The site's WordPress sign-in and admin are not for this CLI. The CLI never sends `/wp-login.php*`; the user does it on the site.
- The site's WordPress sign-in and admin are not for this CLI. The CLI never sends `/xmlrpc.php*`; the user does it on the site.
<!-- never:end -->
