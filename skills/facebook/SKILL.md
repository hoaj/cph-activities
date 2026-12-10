---
name: facebook
description: Use when the user asks what a café, venue or club that posts its events only on Facebook has coming up, given its Facebook page (ANKER2450, or the page's link), on a day or in a period. Reads each page's public events tab signed out, in Chrome: start, place, host, cancelled state and the event's Facebook link. Read only.
---
<<<<<<< HEAD
<!-- version: 0.37.2 -->
=======
<!-- version: 0.38.0 -->
>>>>>>> cb2d042 (add-skill: parken)

# facebook

- `bin/facebook` (`bin/facebook.exe` on Windows) in this skill's folder is a CLI for https://www.facebook.com; below, `facebook` means that path. Every command prints exactly one JSON document on stdout; progress goes to stderr.
- Write commands (marked in the table) print a dry run without `--confirm`. Show the user the dry run and get an explicit yes before rerunning with `--confirm`.
- A Task that spans several logins or sites is never one command: chain commands from each CLI skill.
- Session, network and input failures are handled here. Only Drift, bugs (a bot block that keeps happening is one), and missing Tasks go to the `cph-activities-feedback` skill.

## Commands

<!-- commands:start -->
| Command | Flags | Does |
|---|---|---|
| `facebook event list` | `--page <page>...` a Facebook page, as its name in the address (ANKER2450) or its link; repeat for several<br>`[--from <from>]` first date, YYYY-MM-DD (default: today)<br>`[--to <to>]` last date, YYYY-MM-DD (default: the same as --from)<br>`[--include-cancelled]` also events Facebook marks as cancelled<br>`[--limit <n>]` most events to return (default 40) | Upcoming events hosted by the Facebook pages you name (a café, a venue, a club), read signed out from each page's events tab, on a day or period, soonest first, with start, place, host, cancelled state and the event's Facebook link |
| `facebook event show` | `--url <url>` the event's link: a `url` from `event list`, or the number in it | One Facebook event's own page, read signed out: what `event list` lacks. The host's whole text (e-mail addresses and phone numbers replaced by [e-mail] and [telefon]), the start the page shows and its end time when it ends within a day, the price from the text's price line ("Entré: 140 kr."; a price elsewhere in the text is not read) and the ticket link the host gave |
<!-- commands:end -->

Built-ins: `help` (commands, flags, exit codes as JSON; `<command> --help` prints one command's flags), `check [--op <name>] [--writes]`, `doctor`, `version`, and `login` when the site needs one. Global flags: `--account <id>`, `--confirm`.

Run the command the user's question needs. There is no setup step; recover only on failure.

## When it fails

A failure is `{"error": {"kind", "message", "next", ...}}` with a fixed exit code. Do what `next` says:

| Exit / case | kind | Do |
|---|---|---|
| `bin/facebook` missing | | Run `bash <this skill's folder>/install.sh` once (Git Bash on Windows), then retry |
| 1 | bug | Tell the user and offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 2 | input | Fix the flags (see `facebook help`) |
| 2, error lists accounts | input | Ask the user which account, then pass `--account <id>` on this and later calls |
| 3 | drift | Stop. Offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 4 | session | Run `facebook login`; the user signs in in the Chrome window; rerun the command (only skills with `login` exit 4) |
| 5 | network | Tell the user the site isn't responding, and stop |
| 5, error has `blocked` | network | Tell the user the site refused the request as automated traffic, and stop; do not retry to find out. Ask the user whether it happens every time; if so, offer a bug report with `cph-activities-feedback` (the site blocks the CLI). File only on a yes |
| 5, `blocked` is `sign-in-wall` | network | Tell the user the site showed its sign-in page instead, as it does to busy signed-out visitors, and stop; do not retry now or work around it. Try again in a few hours; offer a bug report only if it still happens after a day |
| The CLI can't do what the user asked | | Offer a feature request with `cph-activities-feedback` |
| The user asks whether it works, or a failure looks odd | | Run `facebook check` and report what it prints |

On Drift the site has changed away from what the CLI understands. Stop the task there. Answer only from what the CLI returns: never work around Drift with `curl`, raw API calls or the browser, because that answer would rest on a response nobody has checked.

## When NOT to use

- Signing in, a user's own feed, groups, private events or events a page only shares with its followers: the skill reads public pages signed out.
- Finding pages or searching all of Facebook for events: the user names the pages.
- Joining or answering an event: never. Give the user the event's `url`.
- Venues with their own calendar: use `billetto event search`, `kultunaut event list` and the other skills.
- Anything the Commands table does not list: offer a feature request instead of improvising, except what the lines at the end of this list name, which the user always does on the site.
- Bulk scraping or automated polling of the site.
<!-- never:start -->
- Posting, reacting, answering an event or changing anything on Facebook: the skill only reads public pages. The CLI never sends `POST /*`; the user does it on the site.
- Posting, reacting, answering an event or changing anything on Facebook: the skill only reads public pages. The CLI never sends `PUT /*`; the user does it on the site.
- Posting, reacting, answering an event or changing anything on Facebook: the skill only reads public pages. The CLI never sends `PATCH /*`; the user does it on the site.
- Posting, reacting, answering an event or changing anything on Facebook: the skill only reads public pages. The CLI never sends `DELETE /*`; the user does it on the site.
<!-- never:end -->
