# Drift fixer

When the daily check (`.github/workflows/drift-check.yml`) has an open issue, its `fix` job wakes a Railway cloud agent over SSH. There Claude, on the maintainer's subscription and always on Sonnet, runs site-cli-creator's `fix` mode on it. Decisions: [#72](https://github.com/hoaj/cph-activities/issues/72).

| File | What it does |
|---|---|
| `fix-issue` | one issue, from reading it to the pull request; its header says which user does what |
| `gate` | which files a fix may change; tested by `tests/fixer-gate.test.ts` |
| `prompt.txt` | what Claude is told |
| `report` | what the issue says about how it ended; run by the workflow, tested by `tests/fixer-report.test.ts` |
| `bin/gh` | Claude's `gh`: a recorder with no access to GitHub |
| `bin/stopped` | how Claude says why it stopped |
| `managed-settings.json` | the policy Claude cannot change: Sonnet, no connectors, no attribution |
| `setup` | makes the VM from scratch |

**A pull request, with a comment on the issue,** when the issue reproduces on the VM and the fix passes typecheck and `check` against the live site. **The maintainer merges; the fixer never does.** It may change its skill's code, tests, Captures and SKILL.md, and elsewhere only the version.

**How it ends** (`report`). The issue gets a comment, the label `fixer-stopped`, and the maintainer as assignee, so that GitHub tells them. Remove the label to let it try again.

| It ends with | Extra label | Run |
|---|---|---|
| a pull request to merge | | green |
| a fault in the code that site-cli-creator generates: fix it there, then upgrade this plugin. The fixer works in this repo only | `site-cli-creator` | red |
| something only the maintainer can do: a decision, a sign-in, a captcha, a site that blocks the VM or GitHub | `needs-you` | red (green when it blocks GitHub) |
| no fix, after one try | | red |
| an outage (the VM, GitHub, a usage limit): tried again after the next daily check, without a comment | `fixer-retry-1`, `fixer-retry-2`, and the third time `needs-you` | red |

Claude picks its reason with `bin/stopped` from a fixed list. Nothing it writes is published: its explanation is in the run's log on the VM. One pull request is open at a time, since each takes the next version. **Never touched:** issues that users or agents file.

## The VM

1. Make a cloud agent in a Railway project of its own, copy this folder to it and run `setup` as root.
2. **Claude:** make a token with `claude setup-token` and save it in `/etc/drift-fixer/claude-token`. Never `/login` on the VM: it brings the owner's claude.ai connectors. It lasts a year.
3. **GitHub:** save a fine-grained token for this repo only (Contents and Pull requests: read and write, Issues: read) in `/etc/drift-fixer/gh-token`. Run `setup` again: it gives each token to the one user that may read it.
4. **The way in:** an SSH key registered with Railway, as the secret `DRIFT_FIXER_SSH_KEY` of the environment `drift-fixer` (only `main` may use it), with `DRIFT_FIXER_SSH_TARGET` (`agent:<…>@ssh.railway.com`) and the variable `DRIFT_FIXER_KNOWN_HOSTS`. The key opens every service of the Railway account, and the VM's root holds the owner's Railway and GitHub tokens.

Each run keeps its folder on the VM, `/var/lib/drift-fixer/<issue>-<time>`, with Claude's transcript in `log/`. When a run ends, only `log/` is kept, for two months.

**What is left:** Claude's own commands can read its Claude token, so a tricked Claude could send it somewhere. That token can use the subscription and nothing else.
