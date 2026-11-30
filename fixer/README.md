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

**Merged unattended:** a Drift that reproduces on the VM, whose fix passes `check` against the live site and then CI, and only renames what a Contract reads: a field, a selector or an attribute, and the property a command reads it from. Every changed line is the line it replaces, but for that name. Captures and version pins may change too.

**Left to the maintainer, with a comment and the label `fixer-stopped`:** every other fix, and every issue it gives up on. Remove the label to let it try again. **Never touched:** issues that users or agents file, and `blocked` ones.

## The VM

1. Make a cloud agent in a Railway project of its own, copy this folder to it and run `setup` as root.
2. **Claude:** make a token with `claude setup-token` and save it in `/etc/drift-fixer/claude-token`. Never `/login` on the VM: it brings the owner's claude.ai connectors. It lasts a year.
3. **GitHub:** save a fine-grained token for this repo only (Contents, Issues and Pull requests: read and write) in `/etc/drift-fixer/gh-token`. Run `setup` again: it gives each token to the one user that may read it.
4. **The way in:** an SSH key registered with Railway, as the secret `DRIFT_FIXER_SSH_KEY` of the environment `drift-fixer` (only `main` may use it), with `DRIFT_FIXER_SSH_TARGET` (`agent:<…>@ssh.railway.com`) and the variable `DRIFT_FIXER_KNOWN_HOSTS`. The key opens every service of the Railway account, and the VM's root holds the owner's Railway and GitHub tokens.

Each run keeps its folder on the VM, `/var/lib/drift-fixer/<issue>-<time>`, with Claude's transcript in `log/`.

**What is left:** a tricked Claude could still send its own Claude token somewhere. That token can use the subscription and nothing else.
