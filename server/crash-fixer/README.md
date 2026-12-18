# The crash fixer

Since #319 the [maintainer routine](../../maintainer/README.md) runs this playbook (`prompt.md`) for the issues below, with its own lock, comments, branch and merge (`maintainer/prompt.md`, *crash*); the crash fixer's own routine is switched off once the maintainer has handled real issues.

When the website server breaks, a Claude Code routine (a cloud scheduled task on claude.ai), on Opus, finds out why and fixes what is ours to fix: a stuck server (one restart) or a bug in `server/` (a tested, reviewed pull request, merged once CI is green, which deploys it). What is not ours it reports: DeepInfra down, a fault in a skill (released code, for site-cli-creator's `fix` mode), Railway, a source. What it does is `prompt.md`; the routine's own prompt only points there. Drift is not its: the [drift fixer](../../fixer/README.md) takes that.

| What starts it | From |
|---|---|
| `website: down or not collecting` (label `website`) | the website job of `.github/workflows/drift-check.yml`, now every hour at :41 (the skills' check stays at twice a day): the website does not answer, or its newest data is 6 hours old. Filed with `github.token`, it starts no workflow: the maintainer routine finds it in its hourly start (`maintainer.yml`, at :23) |
| `collector: <subject>: <kind>` (label `collector`), kind `bug`, `crash`, `timeout`, `input` or `failed` | the collector itself, when the same thing fails twice in a row (`server/README.md`, Issues) |

`network` and `session` (a source that is down or wants a sign-in) and `drift` are not this playbook's: no change to `server/` fixes them. The maintainer routine takes them in its general steps. An outage that files several issues at once starts a fixer for each, but only the first works: it labels its issue `crash-fixer-working`, and the others see it and stop. A subject gets a fixer once a day at most, and the fixers merge one pull request a day at most, and only within `server/src`, `server/tests` and `server/README.md`. The issues close themselves when the subject works again; the fixer never closes one. To see that it starts, open an issue labelled `website` titled `TEST: …`: it comments, closes it and stops.

**It holds** the environment of the weekly judge (`server/judge/README.md`): the archive token and a Railway project token of production, which can read every variable of the service; the maintainer chose that full control on 2026-12-09. It may restart the service, and merge (which deploys); changes to the workflows, `scripts/`, either fixer or the judge it leaves unmerged.

## The routine

Its settings live on claude.ai, not here, so they are written down here.

| Setting | Value |
|---|---|
| Name | `cph-activities crash fixer`, https://claude.ai/code/routines/trig_01HSfU9jLVwHYdfgDbmH27oD |
| Prompt | `You are the crash fixer of hoaj/cph-activities. Do exactly what /home/user/cph-activities/server/crash-fixer/prompt.md says. I, the maintainer, want you to fix it yourself: when prompt.md's checks pass, merge your pull request with gh api PUT pulls/<n>/merge, which deploys it; and you may restart the service once as prompt.md says.` |
| Repository | `hoaj/cph-activities` |
| Model | Opus (`claude-opus-5-5`) |
| Tools | Bash, Read, Edit, Write, Glob, Grep, Agent (the reviewer), TodoWrite |
| Triggers | no schedule; two GitHub `issues.opened` on hoaj/cph-activities: labels include `website`; labels include `collector` and the title matches `^collector: .+: (bug\|crash\|timeout\|input\|failed)$` |
| Connectors | none |
| Environment | `cph-activities judge` (`env_014QkrH3jpi1GC7g1cBWwsFJ`), shared with the weekly judge |
