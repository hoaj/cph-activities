---
name: sydfynskalenderen
description: "Use when the user asks what local organisers have on in and around Svendborg in the next ten days or so, or names Sydfynskalenderen (sydfynskalenderen.dk), South Funen's shared events calendar: concerts, talks, sport, yoga and dance workshops, family events, knitting and board game cafés, markets and meet-ups. Reads the calendar's front page: title, day, start, end, place, price, text and the organiser's link. Svendborg Kommune only, no exhibitions, nothing further ahead. Read only."
---
<!-- version: 0.74.5 -->

# sydfynskalenderen

- `bin/sydfynskalenderen` (`bin/sydfynskalenderen.exe` on Windows) in this skill's folder is a CLI for https://sydfynskalenderen.dk; below, `sydfynskalenderen` means that path. Every command prints exactly one JSON document on stdout; progress goes to stderr.
- Write commands (marked in the table) print a dry run without `--confirm`. Show the user the dry run and get an explicit yes before rerunning with `--confirm`.
- A Task that spans several logins or sites is never one command: chain commands from each CLI skill.
- Session, network and input failures are handled here. Only Drift, bugs (a bot block that keeps happening is one), and missing Tasks go to the `hvaskerder-feedback` skill.

## Commands

<!-- commands:start -->
| Command | Flags | Does |
|---|---|---|
| `sydfynskalenderen event list` | `[--from <from>]` first date, YYYY-MM-DD (default: today)<br>`[--to <to>]` last date, YYYY-MM-DD (default: the same as --from)<br>`[--city <svendborg>]` the city, by its word in <city>.hvaskerder.dk (default svendborg: Svendborg Kommune)<br>`[--include-cancelled]` also events the site marks as cancelled<br>`[--limit <n>]` most events to return (default 40) | What local organisers in and around Svendborg have entered in Sydfynskalenderen for a day or period in the next ten days or so, soonest first: concerts, talks, sport, workshops, family events, markets and meet-ups, each with its start, place, price, text and link. No exhibitions |
<!-- commands:end -->

Built-ins: `help` (commands, flags, exit codes as JSON; `<command> --help` prints one command's flags), `check [--op <name>] [--writes]`, `doctor`, `version`, and `login` when the site needs one. Global flags: `--account <id>`, `--confirm`.

Run the command the user's question needs. There is no setup step; recover only on failure.

## Reading the rows

Source: **Sydfynskalenderen** (https://sydfynskalenderen.dk/), where organisers on South Funen enter their own events. Name it when you present a row, and always give the row's `url`. One run is one load of the front page, whatever the period.

- **How far ahead:** the front page shows the next ten days or so; `lastDay` is the last day it has events for, and may have more of them than the page shows. No row after `lastDay` does not mean that nothing is on. The rest of the calendar is behind a search with a reCAPTCHA, which this CLI does not use: for a later day, say so and give the user https://sydfynskalenderen.dk/.
- **Where:** Svendborg Kommune (`area`). What the calendar has on Langeland and Ærø and in Faaborg-Midtfyn is left out, and so are exhibitions, which it lists apart.
- `date`, `time` and `endTime` are Copenhagen time. `endTime` is null when the organiser gives none, or one more than twelve hours later.
- `title`: the calendar writes titles in capitals. The CLI writes them as a sentence, so a name may have lost its capital: the organiser's page (`link`) has it right.
- `category` is the calendar's own: Musik, Foredrag, Teater, Film, Sport, Motion & bevægelse, For Børn/familie, Natur or Diverse/Andet.
- **Prices:** `priceText` is what the organiser wrote. `priceMinDKK` and `priceMaxDKK` are the lowest and the highest amount in it (members, children and early birds included), null when it names none. `free` is null when the organiser has not said: say so, never "free". «Gratis når entreen er betalt» is not free: the place takes an entrance fee.
- `link` is the organiser's own page or Facebook event, where one signs up or buys; null when there is none. `description` ends with the organiser's note on the hours, if any.
- `soldOut` is true, and `cancelled` too, only when the organiser has written so. Cancelled events are left out unless you pass `--include-cancelled`.
- `complete: false` means something may be missing: the period takes in today (the page drops an event once it has begun), or the `--limit` cut the list. It says nothing of the days after `lastDay`.

## When it fails

A failure is `{"error": {"kind", "message", "next", ...}}` with a fixed exit code. Do what `next` says:

| Exit / case | kind | Do |
|---|---|---|
| `bin/sydfynskalenderen` missing | | Run `bash <this skill's folder>/install.sh` once (Git Bash on Windows), then retry |
| 1 | bug | Tell the user and offer to file it with `hvaskerder-feedback`, passing the envelope. File only on a yes |
| 2 | input | Fix the flags (see `sydfynskalenderen help`) |
| 2, error lists accounts | input | Ask the user which account, then pass `--account <id>` on this and later calls |
| 3 | drift | Stop. Offer to file it with `hvaskerder-feedback`, passing the envelope. File only on a yes |
| 4 | session | Run `sydfynskalenderen login`; the user signs in in the Chrome window; rerun the command (only skills with `login` exit 4) |
| 5 | network | Tell the user the site isn't responding, and stop |
| 5, error has `blocked` | network | Tell the user the site refused the request as automated traffic, and stop; do not retry to find out. Ask the user whether it happens every time; if so, offer a bug report with `hvaskerder-feedback` (the site blocks the CLI). File only on a yes |
| 5, `blocked` is `sign-in-wall` | network | Tell the user the site showed its sign-in page instead, as it does to busy signed-out visitors, and stop; do not retry now or work around it. Try again in a few hours; offer a bug report only if it still happens after a day |
| The CLI can't do what the user asked | | Offer a feature request with `hvaskerder-feedback` |
| The user asks whether it works, or a failure looks odd | | Run `sydfynskalenderen check` and report what it prints |

On Drift the site has changed away from what the CLI understands. Stop the task there. Answer only from what the CLI returns: never work around Drift with `curl`, raw API calls or the browser, because that answer would rest on a response nobody has checked.

## When NOT to use

- Entering or changing an event in the calendar: the user does it at https://sydfynskalenderen.dk/indtast-arrangement.
- A day more than ten days or so ahead, or another municipality on Funen: the user searches on the site.
- All that is on in Svendborg: ask `kultunaut event list --city svendborg` too, which has more and reaches further.
- Anything the Commands table does not list: offer a feature request instead of improvising, except what the lines at the end of this list name, which the user always does on the site.
- Bulk scraping or automated polling of the site.
<!-- never:start -->
- Entering, changing or deleting an event, and writing to Sydfynskalenderen, is the user's own, on the site. The CLI never sends `POST /*`; the user does it on the site.
- Entering, changing or deleting an event, and writing to Sydfynskalenderen, is the user's own, on the site. The CLI never sends `PUT /*`; the user does it on the site.
- Entering, changing or deleting an event, and writing to Sydfynskalenderen, is the user's own, on the site. The CLI never sends `PATCH /*`; the user does it on the site.
- Entering, changing or deleting an event, and writing to Sydfynskalenderen, is the user's own, on the site. The CLI never sends `DELETE /*`; the user does it on the site.
- The site's API is for those Sydfynskalenderen has given access to. The CLI never sends `/api/*`; the user does it on the site.
<!-- never:end -->
