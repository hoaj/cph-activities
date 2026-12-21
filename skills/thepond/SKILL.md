---
name: thepond
description: "Use when the user asks for queer or LGBT+ community events in Copenhagen, or what is on at The Pond (a queer café and community space on Nørrebro) on a day, a weekend or in a period: book clubs, Ace/Aro+ and trans cafés, poetry nights, crafts, board games, Danish language café. Reads The Pond's own events page on thepondcph.com: start and end, the page's short description, and a price when it states one. Read only."
---
<!-- version: 0.72.1 -->

# thepond

- `bin/thepond` (`bin/thepond.exe` on Windows) in this skill's folder is a CLI for https://www.thepondcph.com; below, `thepond` means that path. Every command prints exactly one JSON document on stdout; progress goes to stderr.
- Write commands (marked in the table) print a dry run without `--confirm`. Show the user the dry run and get an explicit yes before rerunning with `--confirm`.
- A Task that spans several logins or sites is never one command: chain commands from each CLI skill.
- Session, network and input failures are handled here. Only Drift, bugs (a bot block that keeps happening is one), and missing Tasks go to the `cph-activities-feedback` skill.

## Commands

<!-- commands:start -->
| Command | Flags | Does |
|---|---|---|
| `thepond event list` | `[--from <from>]` first date an event starts on, YYYY-MM-DD (default: today)<br>`[--to <to>]` last date an event starts on, YYYY-MM-DD (default: the same as --from)<br>`[--include-cancelled]` also events the page marks as cancelled or postponed<br>`[--limit <n>]` most events to return (default 40) | Upcoming events at The Pond, a queer/LGBT+ café and community space on Nørrebro (Poppelgade 6, Copenhagen), on a day or period, soonest first: book clubs, cafés, poetry nights, crafts and games, with start and end time, the page's short description, and a price when it states one |
<!-- commands:end -->

Built-ins: `help` (commands, flags, exit codes as JSON; `<command> --help` prints one command's flags), `check [--op <name>] [--writes]`, `doctor`, `version`, and `login` when the site needs one. Global flags: `--account <id>`, `--confirm`.

Run the command the user's question needs. There is no setup step; recover only on failure.

## Reading the rows

Source: **The Pond** (https://www.thepondcph.com), Poppelgade 6, 2200 København N. Name it when you present a row, and always give the row's `url`. One run is one load of the events page.

- `date` and `time` are when the event starts in Copenhagen; `endDate` and `endTime` when it ends.
- `description` is the page's short excerpt, not the whole event text; the event's page (`url`) has the rest (what to bring, whether to sign up).
- **Prices are rarely stated.** Most events are free community meetups, but the list does not say so: `priceMinDKK`, `priceMaxDKK` and `free` are null unless the excerpt states an amount in kroner or that entry is free. Null is unknown, never "free".
- **`soldOut`** is true only when the title or a line of its own says so (sold out, fully booked), else null.
- **Cancelled events** are left out unless you pass `--include-cancelled`; then `cancelled` is true on them.
- `ticketUrl` is a ticket seller's link from the excerpt, rarely there. Give it to the user and never fetch it.
- `complete: false` means something is missing: `unreadable` counts event cards that could not be read (say so instead of "no more"), the `--limit` cut the list, or the search reaches further back than the page's latest past events.
- The site usually lists only the next few weeks; an empty later period may only mean nothing is posted yet.

## When it fails

A failure is `{"error": {"kind", "message", "next", ...}}` with a fixed exit code. Do what `next` says:

| Exit / case | kind | Do |
|---|---|---|
| `bin/thepond` missing | | Run `bash <this skill's folder>/install.sh` once (Git Bash on Windows), then retry |
| 1 | bug | Tell the user and offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 2 | input | Fix the flags (see `thepond help`) |
| 2, error lists accounts | input | Ask the user which account, then pass `--account <id>` on this and later calls |
| 3 | drift | Stop. Offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 4 | session | Run `thepond login`; the user signs in in the Chrome window; rerun the command (only skills with `login` exit 4) |
| 5 | network | Tell the user the site isn't responding, and stop |
| 5, error has `blocked` | network | Tell the user the site refused the request as automated traffic, and stop; do not retry to find out. Ask the user whether it happens every time; if so, offer a bug report with `cph-activities-feedback` (the site blocks the CLI). File only on a yes |
| 5, `blocked` is `sign-in-wall` | network | Tell the user the site showed its sign-in page instead, as it does to busy signed-out visitors, and stop; do not retry now or work around it. Try again in a few hours; offer a bug report only if it still happens after a day |
| The CLI can't do what the user asked | | Offer a feature request with `cph-activities-feedback` |
| The user asks whether it works, or a failure looks odd | | Run `thepond check` and report what it prints |

On Drift the site has changed away from what the CLI understands. Stop the task there. Answer only from what the CLI returns: never work around Drift with `curl`, raw API calls or the browser, because that answer would rest on a response nobody has checked.

## When NOT to use

- Signing up for an event: never. Give the user the row's `url`.
- Other queer or community events in Copenhagen: use `kultunaut event list`, `billetto event search` and the Facebook pages the map follows.
- Fetching the site's JSON or iCal formats (`?format=json`, `?format=ical`): robots.txt disallows those formats.
- Anything the Commands table does not list: offer a feature request instead of improvising, except what the lines at the end of this list name, which the user always does on the site.
- Bulk scraping or automated polling of the site.
<!-- never:start -->
- Signing up, buying or sending anything to The Pond is the user's own, on the site. The CLI never sends `POST /*`; the user does it on the site.
- Signing up, buying or sending anything to The Pond is the user's own, on the site. The CLI never sends `PUT /*`; the user does it on the site.
- Signing up, buying or sending anything to The Pond is the user's own, on the site. The CLI never sends `PATCH /*`; the user does it on the site.
- Signing up, buying or sending anything to The Pond is the user's own, on the site. The CLI never sends `DELETE /*`; the user does it on the site.
- The Pond's robots.txt disallows this part of the site. The CLI never sends `/api/*`; the user does it on the site.
- The Pond's robots.txt disallows this part of the site. The CLI never sends `/search*`; the user does it on the site.
- The Pond's robots.txt disallows this part of the site. The CLI never sends `/config*`; the user does it on the site.
- The Pond's robots.txt disallows this part of the site. The CLI never sends `/account*`; the user does it on the site.
- The Pond's robots.txt disallows this part of the site. The CLI never sends `/commerce/*`; the user does it on the site.
- The Pond's robots.txt disallows this part of the site. The CLI never sends `/static/*`; the user does it on the site.
<!-- never:end -->
