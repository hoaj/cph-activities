# Drift fixer

When the daily check (`.github/workflows/drift-check.yml`) has an open issue, its `fix` job wakes a Railway cloud agent over SSH. There Claude, on the maintainer's subscription and always on Sonnet, runs site-cli-creator's `fix` mode on it. Decisions: [#72](https://github.com/hoaj/cph-activities/issues/72).

| File | What it does |
|---|---|
| `fix-issue` | one issue, from reading it to the merge; its header says which user does what |
| `gate` | what a fix may change, and what waits for the maintainer; tested by `tests/fixer-gate.test.ts` |
| `prompt.txt` | what Claude is told |
| `bin/gh` | Claude's `gh`: a recorder with no access to GitHub |
| `managed-settings.json` | the policy Claude cannot change: Sonnet, no connectors, no attribution |
| `setup` | makes the VM from scratch |

**Merged unattended:** a Drift fix that passes `check` against the live site and CI, and changes only Contracts, commands and their helpers, Captures, tests and version pins, with no new import, request or URL, no Contract made looser, no test changed and nothing removed. **Left to the maintainer, with a comment and the label `fixer-stopped`:** every other fix, and every issue it gives up on. Remove the label to let it try again. Issues that users or agents file, and `blocked` ones, are never touched.

## The VM

1. Make a cloud agent in a Railway project of its own, copy this folder to it and run `setup` as root.
2. **Claude:** as `fixer`, run `claude setup-token` and save the token in `/home/fixer/.setup-token` (mode 600). Never `/login`: it brings the owner's claude.ai connectors. It lasts a year.
3. **GitHub:** save a fine-grained token for this repo only (Contents, Issues and Pull requests: read and write) in `/home/keeper/.gh-token` (mode 600).
4. **The way in:** an SSH key registered with Railway, as the secret `DRIFT_FIXER_SSH_KEY` of the environment `drift-fixer` (only `main` may use it), with `DRIFT_FIXER_SSH_TARGET` (`agent:<…>@ssh.railway.com`) and the variable `DRIFT_FIXER_KNOWN_HOSTS`. The key opens every service of the Railway account, and the VM's root holds the owner's Railway and GitHub tokens.

Each run's transcript stays on the VM, in `/home/fixer/runs/<issue>-<time>.jsonl`.
