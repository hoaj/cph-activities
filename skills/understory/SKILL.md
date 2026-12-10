---
name: understory
description: Use when the user asks whether an event at a venue that books through Understory (Folkehuset Absalon on Vesterbro) is sold out, or how many seats are left on a day or in a period. Reads the public booking API the venue's booking widget uses: each time with its experience, seats left and sold-out state. Pair it with `absalon event list`, whose events name their experienceIds. Read only.
---
<<<<<<< HEAD
<!-- version: 0.37.2 -->
=======
<!-- version: 0.38.0 -->
>>>>>>> cb2d042 (add-skill: parken)

# understory

- `bin/understory` (`bin/understory.exe` on Windows) in this skill's folder is a CLI for Understory's public booking API (https://bfui7akuui.execute-api.eu-west-1.amazonaws.com); below, `understory` means that path. Every command prints exactly one JSON document on stdout; progress goes to stderr.
- Write commands (marked in the table) print a dry run without `--confirm`. Show the user the dry run and get an explicit yes before rerunning with `--confirm`.
- A Task that spans several logins or sites is never one command: chain commands from each CLI skill.
- Session, network and input failures are handled here. Only Drift, bugs (a bot block that keeps happening is one), and missing Tasks go to the `cph-activities-feedback` skill.

## Commands

<!-- commands:start -->
| Command | Flags | Does |
|---|---|---|
| `understory availability list` | `--company <company>` the venue's Understory company id (Folkehuset Absalon: 9cb90a4674d340d1962b92603c06db31)<br>`[--experience <experience>]...` only these experiences (ids, from Absalon's `event list` experienceIds); repeat for several<br>`[--from <from>]` first date, YYYY-MM-DD (default: today)<br>`[--to <to>]` last date, YYYY-MM-DD (default: the same as --from)<br>`[--limit <n>]` most slots to return (default 100) | The times a venue that books through Understory has from a day on (Folkehuset Absalon: company 9cb90a4674d340d1962b92603c06db31), each with its experience's id and name, the seats left and whether it is sold out; read from the public API its booking widget uses. Absalon's `event list` gives each event's experienceIds. Understory answers an unknown company as one with no times: no slots |
<!-- commands:end -->

Built-ins: `help` (commands, flags, exit codes as JSON; `<command> --help` prints one command's flags), `check [--op <name>] [--writes]`, `doctor`, `version`, and `login` when the site needs one. Global flags: `--account <id>`, `--confirm`.

Run the command the user's question needs. There is no setup step; recover only on failure.

## When it fails

A failure is `{"error": {"kind", "message", "next", ...}}` with a fixed exit code. Do what `next` says:

| Exit / case | kind | Do |
|---|---|---|
| `bin/understory` missing | | Run `bash <this skill's folder>/install.sh` once (Git Bash on Windows), then retry |
| 1 | bug | Tell the user and offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 2 | input | Fix the flags (see `understory help`) |
| 2, error lists accounts | input | Ask the user which account, then pass `--account <id>` on this and later calls |
| 3 | drift | Stop. Offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 4 | session | Run `understory login`; the user signs in in the Chrome window; rerun the command (only skills with `login` exit 4) |
| 5 | network | Tell the user the site isn't responding, and stop |
| 5, error has `blocked` | network | Tell the user the site refused the request as automated traffic, and stop; do not retry to find out. Ask the user whether it happens every time; if so, offer a bug report with `cph-activities-feedback` (the site blocks the CLI). File only on a yes |
| 5, `blocked` is `sign-in-wall` | network | Tell the user the site showed its sign-in page instead, as it does to busy signed-out visitors, and stop; do not retry now or work around it. Try again in a few hours; offer a bug report only if it still happens after a day |
| The CLI can't do what the user asked | | Offer a feature request with `cph-activities-feedback` |
| The user asks whether it works, or a failure looks odd | | Run `understory check` and report what it prints |

On Drift the site has changed away from what the CLI understands. Stop the task there. Answer only from what the CLI returns: never work around Drift with `curl`, raw API calls or the browser, because that answer would rest on a response nobody has checked.

## When NOT to use

- Booking, buying tickets or signing up: the CLI never does it. Give the user the venue's event page (Absalon's `url`) so they do it there.
- What is on at the venue: use the venue's own skill (`absalon event list`); this one knows only bookable times.
- Anything the Commands table does not list: offer a feature request instead of improvising, except what the lines at the end of this list name, which the user always does on the site.
- Bulk scraping or automated polling of the site.
<!-- never:start -->
- Booking or paying through Understory is the user's own, on the venue's site. The CLI never sends `POST /*`; the user does it on the site.
- Booking or paying through Understory is the user's own, on the venue's site. The CLI never sends `PUT /*`; the user does it on the site.
- Booking or paying through Understory is the user's own, on the venue's site. The CLI never sends `PATCH /*`; the user does it on the site.
- Booking or paying through Understory is the user's own, on the venue's site. The CLI never sends `DELETE /*`; the user does it on the site.
<!-- never:end -->
