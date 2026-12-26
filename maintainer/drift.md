# A skill's Drift, or its failed check

An issue of the daily check (`.github/workflows/drift-check.yml`): `hvaskerder:<skill>:…` (label `drift`: the site changed away from a Contract) or `check: hvaskerder:<skill>: the daily check failed (<kind>)`. `prompt.md`'s limits and its scripts hold here too; you end the issue as it says.

Read `/home/user/site-cli-creator/skills/site-cli-creator/SKILL.md`, then its `reference/fix.md`: `<gen>` in them is `/home/user/site-cli-creator/skills/site-cli-creator`. Run `bun install --frozen-lockfile` once in `/home/user/site-cli-creator`.

## 1. Does it happen here?

On a fresh `origin/main`, in `skills/<skill>/cli`:

```sh
bun install --frozen-lockfile && SITE_CLI_NONINTERACTIVE=1 SITE_CLI_CHROME=/usr/bin/google-chrome xvfb-run -a bun src/main.ts check --writes
```

- **It fails with this issue:** go on to step 2.
- **It passes, or fails with something else:** `maintainer/later <n> <tomorrow> "check does not fail with it here; the next daily check settles it"`. `maintainer/settle` closes the issue when the daily check passes, and opens it again when a later one finds the same.
- **It passes here again, and github-actions commented "The daily check found this again." after such a wait:** GitHub's machine still finds it, so take it as real. (Without that comment no check has run since: wait again.) The site may answer you from an old cache, or answer GitHub's machine otherwise (salsaacademy, December 2026: its page was rebuilt, and the cache gave the old one for hours). Read what the Operation's Contract needs, then look at the live page or response in other ways: a query that misses the cache, another user agent, a fresh capture. Found: step 2. Nothing found, or the site gives GitHub's machine alone something else (a bot wall that reads as Drift): `maintainer/ask`.
- **The site blocks this machine or GitHub's (`blocked`), wants a sign-in or a captcha:** no change of the Contract fixes that: `maintainer/ask`, with what you would do (`transport: "browser"` in `site.ts`, or `dailyCheck: false`).
- **The site does not answer (exit 5):** `maintainer/later` until tomorrow.

## 2. The fix

Follow every step of `reference/fix.md` up to and including the commit, on your own branch (`claude/maintainer-<n>-<time>`), with two changes: no version bump, and the search for duplicates is `gh api 'search/issues?q=repo:hoaj/hvaskerder+in:title+"<key>"'`; close no duplicate, name it in your report. Where a step needs a person, use `capture.ts --script` with `--headless`, in a fresh `--profile` folder.

- Change only `skills/<skill>/`, and there not what site-cli-creator generates (`cli/src/runtime/`, `cli/src/main.ts`, `cli/build.ts`, `install.sh`), nor `bun.lock` or the dependencies. A fault in the generated code: report it, as `prompt.md`'s *A fault in site-cli-creator* says.
- Never weaken a check to make it pass: no field made optional or looser than what the site now sends, no Operation removed, no `dailyCheck: false`. A looser `output` schema, or a renamed or removed command or output field: `maintainer/ask`.
- Before the pull request the skill typechecks, its tests and the root `./tests/` pass, and `check --writes` (above) passes against the live site with the Operation that drifted among those that ran (`check` also passes when it skips one). Say in the pull request what it answered.

Then the review, the pull request and `maintainer/merge`, as in `prompt.md`'s steps 4 and 5. The merge closes the issue, and the next daily release publishes the fix.
