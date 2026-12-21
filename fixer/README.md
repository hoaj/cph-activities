# Drift fixer

When the daily check (`.github/workflows/drift-check.yml`) has an open issue, its `fix` job starts a Claude Code routine (a cloud scheduled task on claude.ai) through the routine's API trigger: since #319 the [maintainer routine](../maintainer/README.md), which hands each such issue to these scripts (`fixer/next <issue>`). There Claude, on the maintainer's subscription and on Sonnet, runs site-cli-creator's `fix` mode on the issue and reviews the fix. `drift-fixer.yml` and `drift-fixer-report.yml` check each pull request it opens, and the fixer merges it when that check and CI are green. Decisions: [#72](https://github.com/hoaj/cph-activities/issues/72); it ran on a Railway cloud agent before.

| File | What it does |
|---|---|
| `prompt.md` | what Claude is told; the routine's own prompt only points here |
| `next` | the next issue, or only the one given (`fixer/next <issue>`, as the maintainer routine runs it): picks it, checks that it happens on main here too, marks it `fixer-working`; tested by `tests/fixer-routine.test.ts` with `open-pr` |
| `open-pr` | how Claude ends an issue with a fix: one commit, the gate, a search for tokens, then the pull request with a fixed text |
| `merge` | how a pull request of the fixer is merged: only what GitHub checked, then the branch deleted and the release awaited |
| `stop` | how Claude ends an issue without one: a word from a fixed list |
| `relay` | how the routine has an issue told how it ended: a comment `drift-fixer: RESULT …` that `drift-fixer-report.yml` takes off and hands to `report` |
| `verify` | what the workflows ask of a pull request: the gate and a token search, then `check --writes` against the live site on main and on the change; tested by `tests/fixer-verify.test.ts` |
| `gate` | which files a fix may change; tested by `tests/fixer-gate.test.ts` |
| `report` | what the issue says about how it ended, over GitHub's REST API; tested by `tests/fixer-report.test.ts` with `stop`, `relay` and `lib.sh` |
| `settle` | after each daily check: what it says of the issues that did not happen on the fixer's machine, or that the fixer stopped on; tested by `tests/fixer-settle.test.ts` |
| `lib.sh` | which issues the fixer takes, and how `check` is run |

**A pull request, merged,** when the issue reproduces in the routine, the fix passes typecheck, `check` and Claude's review (a fresh subagent's), then the gate and `check` against the live site on GitHub's runner, and CI. The squash merge closes the issue and publishes the release, and the branch is deleted. A pull request that fails the check on GitHub is closed with its branch.

| Workflow | Runs | What it does |
|---|---|---|
| `drift-check.yml`, job `fix` | after each daily check, on `main` | starts the routine when an issue is open, after `settle`; tells the maintainer of a site that blocks GitHub |
| `drift-fixer.yml` | `pull_request`, when the fixer opens one from `claude/drift-fixer-<issue>-<time>` | the gate, then `check --writes` on main and on the change; its verdict as the artifact `verdict`. It runs the change's code, so it has no token and the pull request's own caches |
| `drift-fixer-report.yml` | `workflow_run` after it, and each new issue comment | main's own: the gate again, then the verdict, and `report`; a pass is the status `drift-fixer/verified` on the change's commit. And each `drift-fixer: RESULT …` comment of the routine, handed to `report` |

A fix may change its skill's code, tests, Captures and SKILL.md, and elsewhere only the version. `merge` merges only when `drift-fixer/verified` is set by github-actions, every check on the pull request is green, the branch holds nothing but the checked commit and GitHub's own merges of main (it brings a branch up to date itself), and the version is a patch above main's. Anything else, or a pull request still unmerged six hours after it was opened, ends with `needs-you`. GitHub deletes the branch after the merge (the repo's setting *Automatically delete head branches*: the routine's proxy refuses to delete a branch). The routine's prompt gives the leave to merge (below). A pull request a run left open is merged by the next run (`next` prints `MERGE`), unless its issue is closed or says `needs-you`.

**How it ends** (`report`). The issue gets a comment and the label `fixer-stopped`, and when the maintainer has something to do also them as assignee, so that GitHub tells them. Comment on the issue (or remove the label) to let it try again: the maintainer routine then takes it anew.

| It ends with | Extra label |
|---|---|
| a pull request, then merged and released (the issue closed), or stopped as below | |
| a fault in the code that site-cli-creator generates: fix it there, then upgrade this plugin. The fixer works in this repo only | `site-cli-creator` |
| something only the maintainer can do: a decision, a sign-in, a captcha, a site that blocks the routine or GitHub | `needs-you` |
| no fix, after one try | |
| `check` does not fail with it on the fixer's machine: no comment and nobody assigned, and the next daily check settles it (`settle`). Passes: closed. Found again: `fixer-seen-again`, and the fixer takes it as real, whatever its own `check` says | `fixer-passes` instead of `fixer-stopped` |
| an outage (the routine, GitHub, a usage limit, a run cut off with the issue still `fixer-working` for three hours, a site that stopped answering while Claude worked (`stop outage`), or main moving on before the pull request was merged, which closes it: the fix is then made anew): tried again after the next daily check, without a comment | `fixer-retry-1`, `fixer-retry-2`, and the third time `needs-you` |

**Nothing stays stopped on a check that passes.** An open issue keeps the same Drift from being filed again, so one left open for good hides the next (#278). `settle` therefore closes an issue with `fixer-passes`, `fixer-seen-again` or `fixer-stopped` once a daily check that began after the label passes for its skill (for a Drift: with every Operation run, since `check` also passes when it skips one), and opens it again (`fixer-seen-again`) when a later check finds the same while the closed issue still stands for it (`scripts/drift-check.ts`: a day for a Drift, 14 for a failed check); one the maintainer or a merge closed stays closed. When no check could tell in three days, it ends with `needs-you`. Meanwhile the website's collector files its own issue for a Drift whose daily issue is `fixer-stopped` or `fixer-passes` ([server/README.md](../server/README.md), Issues), which the maintainer routine takes in its general steps.

Claude picks its reason with `stop` from a fixed list (`review` for a critical finding it cannot fix), and `open-pr` writes the pull request's title and text. In the routine GitHub sees the maintainer act (through Claude's app) and tells nobody of their own comment, so what tells the maintainer goes through `relay`, and github-actions says it. Nothing else Claude writes is published: its explanation is in the routine's session on claude.ai. One pull request is open at a time, since each takes the next version. **Never touched:** issues that users or agents file.

## The routine

The drift fixer's routine is now the maintainer routine: its settings, its prompt and its trigger are in [maintainer/README.md](../maintainer/README.md). It follows `prompt.md` here for a drift issue, with `fixer/next <issue>`.

GitHub reaches the routine through Claude's GitHub app and its proxy, as the maintainer, which keeps the credentials out of the machine and refuses GraphQL: so `gh api` everywhere, never `gh issue` or `gh pr`. A routine may push only to `claude/` branches unless told otherwise, hence the fixer's branch names. The API token can only start this routine, and lasts until it is regenerated on claude.ai.

**What is left:** in the routine, Claude can write to GitHub through the proxy (push a branch, comment, label), so a tricked Claude could. The prompt forbids it, and only `open-pr` pushes and only `merge` merges; what it opens is checked again on GitHub, and `merge` waits for that check's status, which only github-actions can be seen to set. The change's own code runs only in `drift-fixer.yml`, as `pull_request` (no token that can write, no secret, and none of main's caches), and could forge the verdict it hands on; `drift-fixer-report.yml` asks the gate itself and reads that verdict as data. No person reads a fix before it is merged: the gate keeps it to the skill's own files, the bump to a patch, and a bad fix is undone by a revert. There is no hard limit on a session's length, and no check that it runs without connectors: both rest on the routine's settings in maintainer/README.md.
