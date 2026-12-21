---
name: designmuseum
description: "Use when the user asks for a guided tour (omvisning) in Danish or English, a morning talk (MORGENFORMAT), a talk show, a workshop (værksted), the knitting club, a family day or another event at Designmuseum Danmark, the design museum (Bredgade 68, Copenhagen K), or what is on there on a day, a weekend or in a period. Reads the museum's own calendar on designmuseum.dk and each event's page: every showing with start, end, room, price and the ticket link. Read only."
---
<!-- version: 0.74.1 -->

# designmuseum

- `bin/designmuseum` (`bin/designmuseum.exe` on Windows) in this skill's folder is a CLI for https://designmuseum.dk; below, `designmuseum` means that path. Every command prints exactly one JSON document on stdout; progress goes to stderr.
- Write commands (marked in the table) print a dry run without `--confirm`. Show the user the dry run and get an explicit yes before rerunning with `--confirm`.
- A Task that spans several logins or sites is never one command: chain commands from each CLI skill.
- Session, network and input failures are handled here. Only Drift, bugs (a bot block that keeps happening is one), and missing Tasks go to the `cph-activities-feedback` skill.

## Commands

<!-- commands:start -->
| Command | Flags | Does |
|---|---|---|
| `designmuseum event list` | `[--from <from>]` first date an event is on, YYYY-MM-DD (default: today)<br>`[--to <to>]` last date an event is on, YYYY-MM-DD (default: the same as --from)<br>`[--query <query>]` words that must all be in the title or the text (any case, accents ignored)<br>`[--include-cancelled]` also events the museum marks as cancelled or postponed<br>`[--limit <n>]` most events to return (default 40) | What is on at Designmuseum Danmark (Bredgade 68, Copenhagen K) on a day or period, soonest first: the Sunday guided tours in Danish and in English, morning talks, talk shows, workshops, the knitting club and family days, each showing with start, end, room, price and the ticket link; not the exhibitions, nor what is only for holders of an annual pass |
<!-- commands:end -->

Built-ins: `help` (commands, flags, exit codes as JSON; `<command> --help` prints one command's flags), `check [--op <name>] [--writes]`, `doctor`, `version`, and `login` when the site needs one. Global flags: `--account <id>`, `--confirm`.

Run the command the user's question needs. There is no setup step; recover only on failure.

## Reading the rows

Source: **Designmuseum Danmark** (https://designmuseum.dk). Name it when you present a row, and give the row's `ticketUrl` when it has one, else its `url`. One run loads the calendar in Danish and in English, and the page of each event that may be on in the period: a handful of pages.

- **Each showing is a row**: a workshop at 10 and at 13 is two rows.
- **The tours:** every Sunday at 14 in Danish, with a theme of its own when the page names one (`Gratis omvisninger: <theme>`), and at 16 in English (`Free guided tour`, its `url` the English page). None on 24, 25, 26 and 31 December and 1 January, when the museum is closed. A theme on another weekday is an extra tour; the page gives the tour's usual hours only, so ask the user to check the hour of that one. Both are 20 people, first come, first served at the ticket desk.
- **Prices:** `priceText` is the museum's own. The tours are called free but need the museum's ticket: `free` is null, never say they are free. `free` is true only for what needs no ticket to the museum (a sign-up may still be needed: `priceText` says so). `priceDKK` is the ordinary ticket of an event with several prices; students and holders of an annual pass often pay less. A workshop "gratis med CopenPay" is null too: it is for those who take part in CopenPay.
- **Left out:** what is only for holders of an annual pass (`KUN MED ÅRSKORT`), and what is on all day in the opening hours, such as exhibitions and the Christmas table.
- `tags` are the calendar's own filters: `omvisninger`, `talks`, `social`, `for-born` (children).
- `room` is where in the museum, `description` the event's text, with the ages when the page gives them.
- `soldOut` is true, and `cancelled` too, when the title or the page says so; the word is left out of `title`. Cancelled and postponed events are left out unless you pass `--include-cancelled`.
- `--query` searches the title and the text.
- `complete: false` means something may be missing: `unreadable` counts events that may be on in the period but whose days could not be read, such as a dinner on "two Thursdays a month" (say so instead of "no more"), the `--limit` cut the list, or the period takes in today or earlier (the calendar is of upcoming events).

## When it fails

A failure is `{"error": {"kind", "message", "next", ...}}` with a fixed exit code. Do what `next` says:

| Exit / case | kind | Do |
|---|---|---|
| `bin/designmuseum` missing | | Run `bash <this skill's folder>/install.sh` once (Git Bash on Windows), then retry |
| 1 | bug | Tell the user and offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 2 | input | Fix the flags (see `designmuseum help`) |
| 2, error lists accounts | input | Ask the user which account, then pass `--account <id>` on this and later calls |
| 3 | drift | Stop. Offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 4 | session | Run `designmuseum login`; the user signs in in the Chrome window; rerun the command (only skills with `login` exit 4) |
| 5 | network | Tell the user the site isn't responding, and stop |
| 5, error has `blocked` | network | Tell the user the site refused the request as automated traffic, and stop; do not retry to find out. Ask the user whether it happens every time; if so, offer a bug report with `cph-activities-feedback` (the site blocks the CLI). File only on a yes |
| 5, `blocked` is `sign-in-wall` | network | Tell the user the site showed its sign-in page instead, as it does to busy signed-out visitors, and stop; do not retry now or work around it. Try again in a few hours; offer a bug report only if it still happens after a day |
| The CLI can't do what the user asked | | Offer a feature request with `cph-activities-feedback` |
| The user asks whether it works, or a failure looks odd | | Run `designmuseum check` and report what it prints |

On Drift the site has changed away from what the CLI understands. Stop the task there. Answer only from what the CLI returns: never work around Drift with `curl`, raw API calls or the browser, because that answer would rest on a response nobody has checked.

## When NOT to use

- Buying tickets or signing up: never. Give the user the `ticketUrl` or the `url`.
- The museum's exhibitions, collections and opening hours: the CLI reads only the calendar. Give https://designmuseum.dk for those.
- Tours for a group of one's own: the user books those on the site.
- Other museums: use `smk event list`, `nationalmuseet event list`, `kulturkbh event list` or `kultunaut event list`.
- Anything the Commands table does not list: offer a feature request instead of improvising, except what the lines at the end of this list name, which the user always does on the site.
- Bulk scraping or automated polling of the site.
<!-- never:start -->
- Buying tickets, signing up or sending anything to Designmuseum Danmark is the user's own, on the site. The CLI never sends `POST /*`; the user does it on the site.
- Buying tickets, signing up or sending anything to Designmuseum Danmark is the user's own, on the site. The CLI never sends `PUT /*`; the user does it on the site.
- Buying tickets, signing up or sending anything to Designmuseum Danmark is the user's own, on the site. The CLI never sends `PATCH /*`; the user does it on the site.
- Buying tickets, signing up or sending anything to Designmuseum Danmark is the user's own, on the site. The CLI never sends `DELETE /*`; the user does it on the site.
- The site's WordPress sign-in and admin are not for this CLI. The CLI never sends `/wp-admin*`; the user does it on the site.
- The site's WordPress sign-in and admin are not for this CLI. The CLI never sends `/wp-login.php*`; the user does it on the site.
- The site's WordPress sign-in and admin are not for this CLI. The CLI never sends `/xmlrpc.php*`; the user does it on the site.
<!-- never:end -->
