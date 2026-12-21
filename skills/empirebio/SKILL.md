---
name: empirebio
description: Use when the user asks for a special film evening at the cinema Empire Bio (Guldbergsgade 29F, Nørrebro, Copenhagen N), such as a preview (forpremiere), a film club with a host, a screening with a guest or a panel, an author talk, a concert film, a listening session or a baby or dog screening, or what is on there on a day, a weekend or in a period. Reads the cinema's own events page on empirebio.dk, with date, start, text and the ticket link; not the ordinary film programme. Read only.
---
<!-- version: 0.72.1 -->

# empirebio

- `bin/empirebio` (`bin/empirebio.exe` on Windows) in this skill's folder is a CLI for https://www.empirebio.dk; below, `empirebio` means that path. Every command prints exactly one JSON document on stdout; progress goes to stderr.
- Write commands (marked in the table) print a dry run without `--confirm`. Show the user the dry run and get an explicit yes before rerunning with `--confirm`.
- A Task that spans several logins or sites is never one command: chain commands from each CLI skill.
- Session, network and input failures are handled here. Only Drift, bugs (a bot block that keeps happening is one), and missing Tasks go to the `cph-activities-feedback` skill.

## Commands

<!-- commands:start -->
| Command | Flags | Does |
|---|---|---|
| `empirebio event list` | `[--from <from>]` first date an event is on, YYYY-MM-DD (default: today)<br>`[--to <to>]` last date an event is on, YYYY-MM-DD (default: the same as --from)<br>`[--query <query>]` words that must all be in the title, the category or the text (any case, accents ignored)<br>`[--include-cancelled]` also events the page marks as cancelled or postponed<br>`[--limit <n>]` most events to return (default 40) | Special events at the cinema Empire Bio (Guldbergsgade 29F, Nørrebro) on a day or period, soonest first: previews, film clubs with a host, screenings with a guest or a panel, author talks, concert films and festivals, each showing with its date, start, text and the ticket link; not the ordinary film programme |
<!-- commands:end -->

Built-ins: `help` (commands, flags, exit codes as JSON; `<command> --help` prints one command's flags), `check [--op <name>] [--writes]`, `doctor`, `version`, and `login` when the site needs one. Global flags: `--account <id>`, `--confirm`.

Run the command the user's question needs. There is no setup step; recover only on failure.

## Reading the rows

Source: **Empire Bio** (https://www.empirebio.dk/events/). Name it when you present a row, and give the row's `ticketUrl` when it has one, else its `url`. One run is one load of the events page, which reaches a month or two ahead.

- **Only special events.** The ordinary film programme is not in the rows, nor are the page's standing entries with no date of their own: Pitchblack Playback (albums played in the dark, https://www.empirebio.dk/pitchblack-playback/), the Lind & Lahme book club (https://www.empirebio.dk/lind-lahme-bogklub/) and Empire International, films with English subtitles (https://www.empirebio.dk/empire-international/). A single evening of theirs is a row when the events page dates it.
- `category` is the line above the title, in the cinema's own words: `FORPREMIERE` (a preview before the film opens), `SÆRVISNING`, `GENSYN` (a film shown again), `TALK`, or the host or series (`ANN LINDS FILMKLUB`, `MORSKABET X BABYBIO` for parents with a baby, `HUNDEBIO` with the dog). Read it with the title: `CLUB KID` alone may be three different evenings.
- **Each showing is a row**: two dates or two starts in one entry are two rows. A festival or a run of days is a row per day, with `time` null: say that the days' films and starts are on its page.
- The page writes no year: `date` is the coming one. `endTime` is null unless the page gives it, which it rarely does.
- **Prices:** the page names none, so `priceDKK`, `free` and `priceText` are always null: unknown, never "free". The ticket shop shows the price. Members of Cineville or Klub Empire may pay less, which `description` may mention.
- **Members only:** an evening only members can enter is left out. The Cineville Social Club stays: its ticket page says it is open to everyone.
- `soldOut` is true, and `cancelled` too, only when the page says so; null is unknown, and the ticket shop knows. The word is left out of `title`. Cancelled and postponed events are left out unless you pass `--include-cancelled`.
- Entries marked `TBA` or `Coming soon` are left out: nothing is announced.
- `--query` searches the title, the category and the text.
- `complete: false` means something may be missing: `unreadable` counts events in the period (or with no readable date) that could not be read (say so instead of "no more"), the `--limit` cut the list, or the period takes in today or earlier (the page is of upcoming events).

## When it fails

A failure is `{"error": {"kind", "message", "next", ...}}` with a fixed exit code. Do what `next` says:

| Exit / case | kind | Do |
|---|---|---|
| `bin/empirebio` missing | | Run `bash <this skill's folder>/install.sh` once (Git Bash on Windows), then retry |
| 1 | bug | Tell the user and offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 2 | input | Fix the flags (see `empirebio help`) |
| 2, error lists accounts | input | Ask the user which account, then pass `--account <id>` on this and later calls |
| 3 | drift | Stop. Offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 4 | session | Run `empirebio login`; the user signs in in the Chrome window; rerun the command (only skills with `login` exit 4) |
| 5 | network | Tell the user the site isn't responding, and stop |
| 5, error has `blocked` | network | Tell the user the site refused the request as automated traffic, and stop; do not retry to find out. Ask the user whether it happens every time; if so, offer a bug report with `cph-activities-feedback` (the site blocks the CLI). File only on a yes |
| 5, `blocked` is `sign-in-wall` | network | Tell the user the site showed its sign-in page instead, as it does to busy signed-out visitors, and stop; do not retry now or work around it. Try again in a few hours; offer a bug report only if it still happens after a day |
| The CLI can't do what the user asked | | Offer a feature request with `cph-activities-feedback` |
| The user asks whether it works, or a failure looks odd | | Run `empirebio check` and report what it prints |

On Drift the site has changed away from what the CLI understands. Stop the task there. Answer only from what the CLI returns: never work around Drift with `curl`, raw API calls or the browser, because that answer would rest on a response nobody has checked.

## When NOT to use

- Buying tickets or signing up: never. Give the user the `ticketUrl` (Empire Bio's own shop), which the user opens; never fetch it.
- What films run at Empire Bio, or in any cinema, on an ordinary day: give https://www.empirebio.dk for Empire Bio's programme.
- Other special screenings, talks and film clubs: use `kulturkbh event list`, `absalon event list` or `kultunaut event list`.
- Anything the Commands table does not list: offer a feature request instead of improvising, except what the lines at the end of this list name, which the user always does on the site.
- Bulk scraping or automated polling of the site.
<!-- never:start -->
- Buying tickets, signing up or sending anything to Empire Bio is the user's own, on the site. The CLI never sends `POST /*`; the user does it on the site.
- Buying tickets, signing up or sending anything to Empire Bio is the user's own, on the site. The CLI never sends `PUT /*`; the user does it on the site.
- Buying tickets, signing up or sending anything to Empire Bio is the user's own, on the site. The CLI never sends `PATCH /*`; the user does it on the site.
- Buying tickets, signing up or sending anything to Empire Bio is the user's own, on the site. The CLI never sends `DELETE /*`; the user does it on the site.
- The site's WordPress sign-in and admin are not for this CLI. The CLI never sends `/wp-admin*`; the user does it on the site.
- The site's WordPress sign-in and admin are not for this CLI. The CLI never sends `/wp-login.php*`; the user does it on the site.
- The site's WordPress sign-in and admin are not for this CLI. The CLI never sends `/xmlrpc.php*`; the user does it on the site.
<!-- never:end -->
