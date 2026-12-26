---
name: instagram
description: "Use when the user asks what is on at Rain Dogs, Ingolfs Kaffebar, Broens Gadekøkken or the clubs Jolene and Baggen in Copenhagen, at 105 bar & køkken or the wine bar Vinsted in Svendborg, or what the Instagram account @cphevents recommends this week: events announced on Instagram only (quizzes, bingo, game nights, markets, free events). Reads the posts and posters of a few chosen accounts; every row links to its post. Read only."
---
<!-- version: 0.74.5 -->

# instagram

- `bin/instagram` (`bin/instagram.exe` on Windows) in this skill's folder is a CLI for https://www.instagram.com; below, `instagram` means that path. Every command prints exactly one JSON document on stdout; progress goes to stderr.
- Write commands (marked in the table) print a dry run without `--confirm`. Show the user the dry run and get an explicit yes before rerunning with `--confirm`.
- A Task that spans several logins or sites is never one command: chain commands from each CLI skill.
- Session, network and input failures are handled here. Only Drift, bugs (a bot block that keeps happening is one), and missing Tasks go to the `hvaskerder-feedback` skill.

## Commands

<!-- commands:start -->
| Command | Flags | Does |
|---|---|---|
| `instagram event list` | `[--from <from>]` first date an event is on, YYYY-MM-DD (default: today)<br>`[--to <to>]` last date an event is on, YYYY-MM-DD (default: the same as --from)<br>`[--query <query>]` words that must all be in the title, the venue or the text (any case, accents ignored)<br>`[--include-cancelled]` also events that their post says are cancelled<br>`[--city <kbh\|svendborg>]` the city, by its word in <city>.hvaskerder.dk (default kbh: Københavns and Frederiksberg Kommune)<br>`[--limit <n>]` most events to return (default 40) | Events that a few places and guides announce on Instagram only (in Copenhagen Rain Dogs, Ingolfs Kaffebar, Broens Gadekøkken, the clubs Jolene and Baggen, @cphevents' weekly list; in Svendborg 105 bar & køkken and Vinsted) on a day or period, soonest first: read by a model from each post's text and poster, each with date, start and price when the post gives them, place and a link to the post |
<!-- commands:end -->

Built-ins: `help` (commands, flags, exit codes as JSON; `<command> --help` prints one command's flags), `check [--op <name>] [--writes]`, `doctor`, `version`, and `login` when the site needs one. Global flags: `--account <id>`, `--confirm`.

Run the command the user's question needs. Recover only on failure.

## What it needs

- **The posts** come from the `instagram-posts` program of https://github.com/hoaj/instagram-posts-plugin. Install that plugin and set `INSTAGRAM_POSTS_BIN` to its binary, unless it is on the path. This skill sends Instagram nothing itself.
- **The events** are read out of the posts by a model that sees pictures, on DeepInfra: `LLM_API_KEY` (`LLM_BASE_URL` and `LLM_VISION_MODEL` choose another). Neither is in the image for a remote server, so this skill runs only where both are set up. Without a key, read the posts yourself: `instagram-posts post list --user <account>`, then look at each post's text and pictures.

## Reading the rows

- **A model read the date, start and title** from the post's text and pictures (the first five). Past dates and dates on another weekday than the one the model read in the post are left out, but a wrong one can remain: give the row's `url` and tell the user to check the post before going.
- `time` null means the post gives no start (@cphevents never does). `free` and `priceDKK` null mean unknown, never free.
- `account` is the place's Instagram account, or the one that posted.
- **Left out:** an event on more than 3 dates, and posts more than 45 days old.
- `complete: false`: a post or an account could not be read this time; an account's events stay from its last reading for three days.
- The accounts are chosen by hand in `cli/src/lib/accounts.ts`, by city: another one is a feature request.

## When it fails

A failure is `{"error": {"kind", "message", "next", ...}}` with a fixed exit code. Do what `next` says:

| Exit / case | kind | Do |
|---|---|---|
| `bin/instagram` missing | | Run `bash <this skill's folder>/install.sh` once (Git Bash on Windows), then retry |
| 1 | bug | Tell the user and offer to file it with `hvaskerder-feedback`, passing the envelope. File only on a yes |
| 2 | input | Fix the flags (see `instagram help`) |
| 2, error lists accounts | input | Ask the user which account, then pass `--account <id>` on this and later calls |
| 3 | drift | Stop. Offer to file it with `hvaskerder-feedback`, passing the envelope. File only on a yes |
| 4 | session | Run `instagram login`; the user signs in in the Chrome window; rerun the command (only skills with `login` exit 4) |
| 5 | network | Tell the user the site isn't responding, and stop |
| 5, error has `blocked` | network | Tell the user the site refused the request as automated traffic, and stop; do not retry to find out. Ask the user whether it happens every time; if so, offer a bug report with `hvaskerder-feedback` (the site blocks the CLI). File only on a yes |
| 5, `blocked` is `sign-in-wall` | network | Tell the user the site showed its sign-in page instead, as it does to busy signed-out visitors, and stop; do not retry now or work around it. Try again in a few hours; offer a bug report only if it still happens after a day |
| The CLI can't do what the user asked | | Offer a feature request with `hvaskerder-feedback` |
| The user asks whether it works, or a failure looks odd | | Run `instagram check` and report what it prints |

On Drift the site has changed away from what the CLI understands. Stop the task there. Answer only from what the CLI returns: never work around Drift with `curl`, raw API calls or the browser, because that answer would rest on a response nobody has checked.

## When NOT to use

- Another Instagram account: `instagram-posts post list` reads any public one.
- A venue with its own source in this plugin: that has its whole programme.
- Anything the Commands table does not list: offer a feature request instead of improvising, except what the lines at the end of this list name, which the user always does on the site.
- Bulk scraping or automated polling of the site.
<!-- never:start -->
- This skill sends Instagram nothing itself: instagram-posts reads the public accounts. The CLI never sends `/api/*`; the user does it on the site.
- This skill sends Instagram nothing itself: instagram-posts reads the public accounts. The CLI never sends `/graphql/*`; the user does it on the site.
<!-- never:end -->
