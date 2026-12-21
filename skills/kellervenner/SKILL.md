---
name: kellervenner
description: "Use when the user asks what is on at Kellervenner, the cellar bar under Restaurant Kareten at Hollænderdybet 1 on Amagerbro (Copenhagen S), or wants an informal evening there: live music, stand-up comedy, a DJ night, a jam night, bingo or music bingo, impro theatre, a Vinterjazz concert. Reads the bar's own calendar on kellervenner.dk: each event with date, start, price, whether it is sold out, the ticket link and the text. Read only."
---
<!-- version: 0.72.0 -->

# kellervenner

- `bin/kellervenner` (`bin/kellervenner.exe` on Windows) in this skill's folder is a CLI for https://kellervenner.dk; below, `kellervenner` means that path. Every command prints exactly one JSON document on stdout; progress goes to stderr.
- Write commands (marked in the table) print a dry run without `--confirm`. Show the user the dry run and get an explicit yes before rerunning with `--confirm`.
- A Task that spans several logins or sites is never one command: chain commands from each CLI skill.
- Session, network and input failures are handled here. Only Drift, bugs (a bot block that keeps happening is one), and missing Tasks go to the `cph-activities-feedback` skill.

## Commands

<!-- commands:start -->
| Command | Flags | Does |
|---|---|---|
| `kellervenner event list` | `[--from <from>]` first date an event is on, YYYY-MM-DD (default: today)<br>`[--to <to>]` last date an event is on, YYYY-MM-DD (default: the same as --from)<br>`[--query <query>]` words that must all be in the title, the categories or the text (any case, accents ignored)<br>`[--include-cancelled]` also events the bar marks as cancelled or postponed<br>`[--limit <n>]` most events to return (default 40) | What is on at Kellervenner, the cellar bar at Hollænderdybet 1 on Amagerbro (Copenhagen S), on a day or period, soonest first: live music, stand-up comedy, DJ nights, jam nights, bingo and music bingo, impro, each with start, price, whether it is sold out and the ticket link; closed days and private parties are left out |
<!-- commands:end -->

Built-ins: `help` (commands, flags, exit codes as JSON; `<command> --help` prints one command's flags), `check [--op <name>] [--writes]`, `doctor`, `version`, and `login` when the site needs one. Global flags: `--account <id>`, `--confirm`.

Run the command the user's question needs. There is no setup step; recover only on failure.

## Reading the rows

Source: **Kellervenner** (https://kellervenner.dk). Name it when you present a row, and give the row's `url`. One run is one request (one more per 50 events); the calendar reaches two to four months ahead.

- **The bar has events a few evenings a week**, Wednesday to Saturday as a rule, and closes for weeks at a time (Christmas and New Year). An empty, `complete` period is an answer: nothing is on. Days the calendar marks `LUKKET`, and evenings let for a private party, are left out, also when they carry a price or "Gratis": do not send the user there.
- `time` is the start of the event; the bar opens earlier, and the text often says when the band goes on and when the sausage stand (pølsevognen) opens. `endTime` is null unless the bar gave an end, which it seldom does.
- **Prices:** `free` is true when the bar writes "Gratis" or "FREE" as the event's price: most evenings of live music and all DJ nights are. `priceDKK` is the ticket (100–230 kr. for comedy, bingo and the bigger bands), `priceText` the same as text. The prices in `description` for beer and cocktails are bar offers, not the entry.
- `ticketUrl` is the ticket shop (place2book.com or Restaurant Kareten's own shop); null when no ticket is needed or it is paid at the door, which the text says.
- `categories` are the bar's own words: `Live musik`, `DJ`, `Comedy`, `Bingo`, `Musik Banko`, `JAM NIGHT`, `Impro Teater`, `Vinterjazz 2027`.
- `soldOut` is true, and `cancelled` too, only when the title says so (`UDSOLGT`, `AFLYST`, `UDSKUDT`, or the same in English); a word that stands alone is left out of `title`, one with a reason or a new date stays in it. Cancelled and postponed events are left out unless you pass `--include-cancelled`. A shop may be sold out before the title says it: say so when a comedy night is close.
- Nothing here needs a membership. An event held in another house is a row with that `venue`, and is left out when it is outside Københavns and Frederiksberg Kommune.
- `--query` searches the title, the categories and the text.
- `complete: false` means something may be missing: `unreadable` counts entries in the period that could not be read (say so instead of "no more"), the `--limit` cut the list, or the period takes in today or earlier.

## When it fails

A failure is `{"error": {"kind", "message", "next", ...}}` with a fixed exit code. Do what `next` says:

| Exit / case | kind | Do |
|---|---|---|
| `bin/kellervenner` missing | | Run `bash <this skill's folder>/install.sh` once (Git Bash on Windows), then retry |
| 1 | bug | Tell the user and offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 2 | input | Fix the flags (see `kellervenner help`) |
| 2, error lists accounts | input | Ask the user which account, then pass `--account <id>` on this and later calls |
| 3 | drift | Stop. Offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 4 | session | Run `kellervenner login`; the user signs in in the Chrome window; rerun the command (only skills with `login` exit 4) |
| 5 | network | Tell the user the site isn't responding, and stop |
| 5, error has `blocked` | network | Tell the user the site refused the request as automated traffic, and stop; do not retry to find out. Ask the user whether it happens every time; if so, offer a bug report with `cph-activities-feedback` (the site blocks the CLI). File only on a yes |
| 5, `blocked` is `sign-in-wall` | network | Tell the user the site showed its sign-in page instead, as it does to busy signed-out visitors, and stop; do not retry now or work around it. Try again in a few hours; offer a bug report only if it still happens after a day |
| The CLI can't do what the user asked | | Offer a feature request with `cph-activities-feedback` |
| The user asks whether it works, or a failure looks odd | | Run `kellervenner check` and report what it prints |

On Drift the site has changed away from what the CLI understands. Stop the task there. Answer only from what the CLI returns: never work around Drift with `curl`, raw API calls or the browser, because that answer would rest on a response nobody has checked.

## When NOT to use

- Buying tickets or booking a table or a party: never. Give the user the `ticketUrl` or the `url`.
- Restaurant Kareten upstairs, its dinners and its menu: the CLI reads only the bar's calendar.
- Football and handball on the bar's screens, happy hour and opening hours: give https://kellervenner.dk.
- Other bars with live music or a quiz: use `jernbanecafeen event list`, `rallys event list`, `mojo event list` or `kultunaut event list`.
- Anything the Commands table does not list: offer a feature request instead of improvising, except what the lines at the end of this list name, which the user always does on the site.
- Bulk scraping or automated polling of the site.
<!-- never:start -->
- Buying tickets, signing up or sending anything to Kellervenner is the user's own, on the site. The CLI never sends `POST /*`; the user does it on the site.
- Buying tickets, signing up or sending anything to Kellervenner is the user's own, on the site. The CLI never sends `PUT /*`; the user does it on the site.
- Buying tickets, signing up or sending anything to Kellervenner is the user's own, on the site. The CLI never sends `PATCH /*`; the user does it on the site.
- Buying tickets, signing up or sending anything to Kellervenner is the user's own, on the site. The CLI never sends `DELETE /*`; the user does it on the site.
- The site's WordPress sign-in and admin are not for this CLI. The CLI never sends `/wp-admin*`; the user does it on the site.
- The site's WordPress sign-in and admin are not for this CLI. The CLI never sends `/wp-login.php*`; the user does it on the site.
- The site's WordPress sign-in and admin are not for this CLI. The CLI never sends `/xmlrpc.php*`; the user does it on the site.
<!-- never:end -->
