# cph-activities

Find events and things to do in Copenhagen, with links to book them yourself.

On the web: [kbh.hvaskerder.dk](https://kbh.hvaskerder.dk), a map of what is on in Copenhagen today and the next 13 days.

A plugin for coding agents (Claude Code, Cursor, Codex, GitHub Copilot CLI). Each CLI skill in `skills/` wraps one site with a small compiled CLI that your agent runs for you. It notices when the site changes (Drift) and, once you agree, reports it here so it gets fixed.

**Maintainer:** [@hoaj](https://github.com/hoaj). Generated with [site-cli-creator](https://github.com/hoaj/site-cli-creator).

## Requirements

- `curl`, which macOS, Linux and Git Bash on Windows already have. The CLI binaries download over HTTPS from this repo's public releases, with no GitHub account.
- [GitHub CLI](https://cli.github.com), logged in (`gh auth login`), only to report a problem with the Feedback skill, or to install from [`hoaj/cph-activities`](https://github.com/hoaj/cph-activities) if it is private (then you also need read access).
- [Google Chrome](https://www.google.com/chrome/), for CLI skills that sign in to a site, have write commands, or send requests from or read the site's pages in Chrome (`billetto` opens it unseen to read billetto.dk's search settings). The skill tells you when it needs it.
- macOS (Apple silicon or Intel), Linux (x64 or arm64) or Windows x64. On Windows the install step runs in Git Bash.

## Install

This repo is its own plugin marketplace, named `cph-activities`: add the marketplace, then install the plugin from it.

### Claude Code

```
/plugin marketplace add hoaj/cph-activities
/plugin install cph-activities@cph-activities
```

### Cursor

Settings → Plugins → Add marketplace → `hoaj/cph-activities`, then install **cph-activities**.

### Codex

```
codex plugin marketplace add hoaj/cph-activities
codex plugin install cph-activities
```

### GitHub Copilot CLI

```
copilot plugin marketplace add hoaj/cph-activities
copilot plugin install cph-activities@cph-activities
```

There is no setup step. The first time your agent uses a CLI skill, it runs that skill's `install.sh`, which downloads the binary matching the skill's version into the skill's `bin/` folder. Skills that need a login open Chrome once for you to sign in.

## Update

Update the plugin in your agent's plugin manager (Claude Code: `/plugin update cph-activities`). A new version lands in a new folder, so the agent downloads the matching binary on first use. Right after a release, the binary can take a few minutes to build; `install.sh` says so when it is not there yet.

## Report a problem

Ask your agent to "report this". The `cph-activities-feedback` skill drafts a GitHub issue on `hoaj/cph-activities` from the CLI's error output (shapes and type names, never your data), shows it to you, and files it only when you say yes. It also files requests for things the plugin cannot do yet.

To check whether the site changed or the problem is on your side, ask your agent to run the skill's `check` command.

## Maintaining

Changes are made with the site-cli-creator generator (`add-skill`, `add-task`, `fix`). A pull request never changes the version: `.github/workflows/release.yml` runs every night at 03:23 UTC (on demand: `gh workflow run release.yml`, with `-f level=minor` or `major` to choose the number), and when something released has changed it bumps the version in a pull request by `hvaskerder-bot`, merges it once CI is green, and builds and publishes the release. Until then a change to a skill is on `main` but not in its binary, and a new skill cannot be installed. What no release holds makes no release (`UNVERSIONED` in `scripts/versions.ts`): the tests, `scripts/`, the CI and drift-check workflows, the [website](server/README.md) (`server/`), `GLOSSARY.md`, `README.md` and the maintainer's local skills (`.claude/skills/`, such as `add-site` for a new source and `find-missing-events` to find the sources the map lacks).

### The maintainer routine

A Claude Code routine on claude.ai maintains the repo by itself ([maintainer/README.md](maintainer/README.md), #319): it takes the open issues that `hoaj` or the repo's automation opened, or that `hoaj` commented on, one at a time, and ends each with a merged pull request, a closed issue with the reason, `waiting` until a date, or one plain question labelled `needs-you` and assigned to you. Answer by commenting on the issue: that starts it again. Anyone else's issue or comment starts nothing; adopt one by commenting on it. What `maintainer/gate` refuses (the workflows, the routines' own files, the generated code, removing a source, what belongs on the map) it asks about and leaves for you to merge.

### Daily drift check

`.github/workflows/drift-check.yml` runs every CLI skill's read-only `check` against its site twice a day, at 05:17 and 17:17 UTC (GitHub starts it hours late and may drop one; on demand: `gh workflow run drift-check.yml`), with the released binary. Drift opens an issue titled with its Fingerprint and labelled `drift`, the same issue a user's report would file, for `fix`; a failing check opens a `bug`, and an expired CI session a `ci-session` issue. On `main` the maintainer routine then takes its issues ([maintainer/README.md](maintainer/README.md)).

Every CLI skill is in it unless its `site.ts` says `dailyCheck: false` (the answer you gave when it was added; change it there to change it, from the next release on). A site that refuses GitHub's runners every time, while the maintainer routine's `check` passes, is set to false too, with the reason in `site.ts` (absalon: Cloudflare; parkrun: an AWS WAF captcha as HTTP 405, which `check` cannot tell from Drift); the website's collector still files that skill's Drift as a `collector` issue. A skill with a login is checked only with a CI session stored as the secret `SESSION_<PLUGIN>_<SKILL>` (upper case, `-` as `_`), which `drift-check.yml` passes to the check by name (`add-skill` writes the line; a login skill without one turns the run red); until then it is skipped with a notice. Make it with a sign-in of its own, never a copy of your own `session.json` (the two would share a refresh token, and whichever renews first spends the other's):

```sh
(cd skills/<skill> && export SITE_CLI_HOME="$(mktemp -d)" && bin/<skill> login && gh secret set SESSION_<PLUGIN>_<SKILL> --repo hoaj/cph-activities < "$SITE_CLI_HOME/session.json"; rm -rf "$SITE_CLI_HOME")
```

A site whose sign-in lasts only hours, or that rotates its refresh token on every renewal, needs this again when the check opens a `ci-session` issue.

A CI login with several accounts is checked for the one in the secret `ACCOUNT_<PLUGIN>_<SKILL>` (an id as `--account` takes it), passed in the same way; without it, `check` stops at the account choice and the run opens a `check: … (input)` issue.

A site that shows signed-out visitors its sign-in page now and then (`signInWall` in `site.ts`) is only in the run's summary on such a day; when the check has seen that page on every run for a day, it opens a `check: … (sign-in-wall)` issue: the site may now want a sign-in for that content. Five skills (bartof, designmuseum, kbhallen, salsaacademy, swingshoes) name their host's "One moment, please..." page there instead: Imunify360 shows it to some of GitHub's addresses, on every request, and it is no Drift (#411, #412).

A captcha on GitHub's runner is no fault while the website, which collects from its own address, still collects the site: for the skills in `WEBSITE_VOUCHES` (`scripts/drift-check.ts`: billetto, #348) it is only in the run's summary while the website's last collection of the skill is ok and under a day old. The runner's `check` stops at the captcha, so it tests none of that skill's Contracts meanwhile: a Drift of theirs is the website's collector's to file.

A run that could not check a skill at all (no released binary to install, a crash) is red, so GitHub tells you. GitHub turns a scheduled workflow off after 60 days with no activity in the repo; turn it back on with `gh workflow enable drift-check.yml --repo hoaj/cph-activities`.
