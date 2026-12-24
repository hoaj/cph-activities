---
name: dyremark
description: "Use when the user asks what is on at Børnenes Dyremark, the children's farm in Karens Minde park in Sydhavnen, on a day or in a period, such as its Christmas tree sale or other open days. Reads the farm's events calendar on boernenesdyremark.dk: opening hours, first and last day, price, text and a link to the event's page. Read only; the waitlist sign-up evenings are left out."
---
<!-- version: 0.74.3 -->

# dyremark

- `bin/dyremark` (`bin/dyremark.exe` on Windows) in this skill's folder is a CLI for https://boernenesdyremark.dk; below, `dyremark` means that path. Every command prints exactly one JSON document on stdout; progress goes to stderr.
- Write commands (marked in the table) print a dry run without `--confirm`. Show the user the dry run and get an explicit yes before rerunning with `--confirm`.
- A Task that spans several logins or sites is never one command: chain commands from each CLI skill.
- Session, network and input failures are handled here. Only Drift, bugs (a bot block that keeps happening is one), and missing Tasks go to the `cph-activities-feedback` skill.

## Commands

<!-- commands:start -->
| Command | Flags | Does |
|---|---|---|
| `dyremark event list` | `[--from <from>]` first date, YYYY-MM-DD (default: today)<br>`[--to <to>]` last date, YYYY-MM-DD (default: the same as --from)<br>`[--include-cancelled]` also events whose title says they are cancelled (aflyst)<br>`[--limit <n>]` most rows to return (default 40) | Events at Børnenes Dyremark, the children's farm in Karens Minde park in Sydhavnen, on a day or period, soonest first: Christmas tree sale and other open days, one row per day of an event that runs for several days, with opening hours, first and last day, price and a link to the event's page. The waitlist sign-up evenings (ventelisteopskrivning) are left out |
<!-- commands:end -->

Built-ins: `help` (commands, flags, exit codes as JSON; `<command> --help` prints one command's flags), `check [--op <name>] [--writes]`, `doctor`, `version`, and `login` when the site needs one. Global flags: `--account <id>`, `--confirm`.

Run the command the user's question needs. There is no setup step; recover only on failure.

## When it fails

A failure is `{"error": {"kind", "message", "next", ...}}` with a fixed exit code. Do what `next` says:

| Exit / case | kind | Do |
|---|---|---|
| `bin/dyremark` missing | | Run `bash <this skill's folder>/install.sh` once (Git Bash on Windows), then retry |
| 1 | bug | Tell the user and offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 2 | input | Fix the flags (see `dyremark help`) |
| 2, error lists accounts | input | Ask the user which account, then pass `--account <id>` on this and later calls |
| 3 | drift | Stop. Offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 4 | session | Run `dyremark login`; the user signs in in the Chrome window; rerun the command (only skills with `login` exit 4) |
| 5 | network | Tell the user the site isn't responding, and stop |
| 5, error has `blocked` | network | Tell the user the site refused the request as automated traffic, and stop; do not retry to find out. Ask the user whether it happens every time; if so, offer a bug report with `cph-activities-feedback` (the site blocks the CLI). File only on a yes |
| 5, `blocked` is `sign-in-wall` | network | Tell the user the site showed its sign-in page instead, as it does to busy signed-out visitors, and stop; do not retry now or work around it. Try again in a few hours; offer a bug report only if it still happens after a day |
| The CLI can't do what the user asked | | Offer a feature request with `cph-activities-feedback` |
| The user asks whether it works, or a failure looks odd | | Run `dyremark check` and report what it prints |

On Drift the site has changed away from what the CLI understands. Stop the task there. Answer only from what the CLI returns: never work around Drift with `curl`, raw API calls or the browser, because that answer would rest on a response nobody has checked.

## When NOT to use

- Signing up for the waitlist, membership, horse or rabbit shares or volunteering: never. Give the user https://boernenesdyremark.dk/events/ or the farm's own pages.
- The waitlist sign-up evenings (ventelisteopskrivning): the command leaves them out on purpose; the user reads them on https://boernenesdyremark.dk/events/.
- Other family outings and farms: use `kultunaut event list` and `kulturkbh event list`.
- Anything the Commands table does not list: offer a feature request instead of improvising, except what the lines at the end of this list name, which the user always does on the site.
- Bulk scraping or automated polling of the site.
<!-- never:start -->
- Signing up for the waitlist, membership, horse or rabbit shares, volunteering or sending anything to Børnenes Dyremark is the user's own, on the site. The CLI never sends `POST /*`; the user does it on the site.
- Signing up for the waitlist, membership, horse or rabbit shares, volunteering or sending anything to Børnenes Dyremark is the user's own, on the site. The CLI never sends `PUT /*`; the user does it on the site.
- Signing up for the waitlist, membership, horse or rabbit shares, volunteering or sending anything to Børnenes Dyremark is the user's own, on the site. The CLI never sends `PATCH /*`; the user does it on the site.
- Signing up for the waitlist, membership, horse or rabbit shares, volunteering or sending anything to Børnenes Dyremark is the user's own, on the site. The CLI never sends `DELETE /*`; the user does it on the site.
<!-- never:end -->
