---
name: smk
description: "Use when the user asks for a guided tour (omvisning), a family tour, the open workshop (Værkstedet), an SMK Fridays evening or another event at SMK, Statens Museum for Kunst, the National Gallery of Denmark (Sølvgade 48, Copenhagen K), or what is on there on a day, a weekend or in a period. Reads the museum's own calendar feed on smk.dk: each showing with start, end, price and the ticket link. Read only."
---
<!-- version: 0.72.1 -->

# smk

- `bin/smk` (`bin/smk.exe` on Windows) in this skill's folder is a CLI for https://www.smk.dk; below, `smk` means that path. Every command prints exactly one JSON document on stdout; progress goes to stderr.
- Write commands (marked in the table) print a dry run without `--confirm`. Show the user the dry run and get an explicit yes before rerunning with `--confirm`.
- A Task that spans several logins or sites is never one command: chain commands from each CLI skill.
- Session, network and input failures are handled here. Only Drift, bugs (a bot block that keeps happening is one), and missing Tasks go to the `cph-activities-feedback` skill.

## Commands

<!-- commands:start -->
| Command | Flags | Does |
|---|---|---|
| `smk event list` | `[--from <from>]` first date an event is on, YYYY-MM-DD (default: today)<br>`[--to <to>]` last date an event is on, YYYY-MM-DD (default: the same as --from)<br>`[--query <query>]` words that must all be in the title or the text (any case, accents ignored)<br>`[--include-cancelled]` also events the museum marks as cancelled or postponed<br>`[--limit <n>]` most events to return (default 40) | What is on at SMK, Statens Museum for Kunst (Sølvgade 48, Copenhagen K) on a day or period, soonest first: guided tours, 15-minute tours of one work, family tours, the open workshop Værkstedet and the SMK Fridays evenings, each showing with start, end, price and the ticket link; not the exhibitions |
<!-- commands:end -->

Built-ins: `help` (commands, flags, exit codes as JSON; `<command> --help` prints one command's flags), `check [--op <name>] [--writes]`, `doctor`, `version`, and `login` when the site needs one. Global flags: `--account <id>`, `--confirm`.

Run the command the user's question needs. There is no setup step; recover only on failure.

## Reading the rows

Source: **SMK – Statens Museum for Kunst** (https://www.smk.dk). Name it when you present a row, and give the row's `url`. One run is one request for the feed, which reaches about a year ahead.

- **Each showing is a row**: a short tour held three times in an afternoon is three rows. Give the user one line with the starts.
- **Prices:** `priceText` is the museum's own, and the entrance to the museum usually comes on top. `Gratis med entrébillet` means free *with a ticket to the museum*: `free` is null, never say it is free. `priceDKK` is the event's own price without the entrance (`75 kr. plus entré` is 75). `free` is true only for what is open to all, such as SMK Fridays. Those under 18 enter the museum free.
- `ticketUrl` is the museum's shop when the event has its own ticket, or the entrance is bought there; null otherwise.
- `description` is the feed's one line. The event's page has the meeting point, the language and the ages.
- The **exhibitions** are not in the feed: give https://www.smk.dk for those.
- `soldOut` is true, and `cancelled` too, only when the title says so; the word is left out of `title`. Cancelled and postponed events are left out unless you pass `--include-cancelled`.
- `--query` searches the title and the line.
- `complete: false` means something may be missing: `unreadable` counts showings in the period (or with no readable date) that could not be read (say so instead of "no more"), the `--limit` cut the list, or the period takes in today or earlier (the feed is of upcoming showings).

## When it fails

A failure is `{"error": {"kind", "message", "next", ...}}` with a fixed exit code. Do what `next` says:

| Exit / case | kind | Do |
|---|---|---|
| `bin/smk` missing | | Run `bash <this skill's folder>/install.sh` once (Git Bash on Windows), then retry |
| 1 | bug | Tell the user and offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 2 | input | Fix the flags (see `smk help`) |
| 2, error lists accounts | input | Ask the user which account, then pass `--account <id>` on this and later calls |
| 3 | drift | Stop. Offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 4 | session | Run `smk login`; the user signs in in the Chrome window; rerun the command (only skills with `login` exit 4) |
| 5 | network | Tell the user the site isn't responding, and stop |
| 5, error has `blocked` | network | Tell the user the site refused the request as automated traffic, and stop; do not retry to find out. Ask the user whether it happens every time; if so, offer a bug report with `cph-activities-feedback` (the site blocks the CLI). File only on a yes |
| 5, `blocked` is `sign-in-wall` | network | Tell the user the site showed its sign-in page instead, as it does to busy signed-out visitors, and stop; do not retry now or work around it. Try again in a few hours; offer a bug report only if it still happens after a day |
| The CLI can't do what the user asked | | Offer a feature request with `cph-activities-feedback` |
| The user asks whether it works, or a failure looks odd | | Run `smk check` and report what it prints |

On Drift the site has changed away from what the CLI understands. Stop the task there. Answer only from what the CLI returns: never work around Drift with `curl`, raw API calls or the browser, because that answer would rest on a response nobody has checked.

## When NOT to use

- Buying tickets or signing up: never. Give the user the `ticketUrl` or the `url`.
- SMK's collection, artworks or exhibitions: the CLI reads only the calendar.
- Other museums: use `nationalmuseet event list`, `kulturkbh event list` or `kultunaut event list`.
- Anything the Commands table does not list: offer a feature request instead of improvising, except what the lines at the end of this list name, which the user always does on the site.
- Bulk scraping or automated polling of the site.
<!-- never:start -->
- Buying tickets, signing up or sending anything to SMK is the user's own, on the site. The CLI never sends `POST /*`; the user does it on the site.
- Buying tickets, signing up or sending anything to SMK is the user's own, on the site. The CLI never sends `PUT /*`; the user does it on the site.
- Buying tickets, signing up or sending anything to SMK is the user's own, on the site. The CLI never sends `PATCH /*`; the user does it on the site.
- Buying tickets, signing up or sending anything to SMK is the user's own, on the site. The CLI never sends `DELETE /*`; the user does it on the site.
- The site's WordPress sign-in and admin are not for this CLI. The CLI never sends `/wp-admin*`; the user does it on the site.
- The site's WordPress sign-in and admin are not for this CLI. The CLI never sends `/wp-login.php*`; the user does it on the site.
- The site's WordPress sign-in and admin are not for this CLI. The CLI never sends `/xmlrpc.php*`; the user does it on the site.
<!-- never:end -->
