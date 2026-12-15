# The weekly judge

Once a week a Claude Code routine (a cloud scheduled task on claude.ai), on Opus, grades last week's analyses: what the cheap model (`LLM_MODEL`) answered for each archived event, against what the prompt's rules say. When the prompt causes a pattern of mistakes, it writes a better rule, shows on events it did not tune on that the cheap model then does better, and merges the change. Each week it comments on the open issue labelled `analysis-judge`. What it does is `prompt.md`; the routine's own prompt only points there.

| File | What it does |
|---|---|
| `prompt.md` | what Claude is told: fetch, sample, grade, decide, try, merge, report |
| `../src/archive.ts` (`judgedDay`) | an archived day as the judge gets it: title, sources, the model's input and answer, and whether that answer is under today's `PROMPT_VERSION`; never the rows |
| `GET /api/archive/<day>` | that day, to `Authorization: Bearer $ARCHIVE_TOKEN`; 404 when the server has no `ARCHIVE_TOKEN` |
| `../scripts/try-prompt.ts` | asks the cheap model with the checkout's `PROMPT`, so a change is tried before it is merged |
| `/scripts/judge-gate.ts` | what the judge's pull request may change: `PROMPT`, and `PROMPT_VERSION` raised by one; tested by `/tests/judge-gate.test.ts` |
| `/.github/workflows/judge-ci.yml` | runs the gate on each `claude/judge-*` pull request, as the check `judge-gate`: `pull_request_target`, so main's workflow and main's gate on a checkout of main, the pull request only read with git |

**What is left:** the event texts it reads are public and untrusted, and it merges its own pull request. The gate keeps an honest judge to the prompt's text: not the answer's shape, not code. But nothing on GitHub makes the check required, so a judge talked into it by a text could merge without it: only the prompt's rules stand there, as with the drift fixer. A bad rule would change what the site's filters show until it is reverted. It holds a Railway token of the production environment (the maintainer's choice, so it can maintain the project), which can read every service variable and deploy.

## The routine

Its settings live on claude.ai, not here, so they are written down here.

| Setting | Value |
|---|---|
| Name | `cph-activities weekly judge` (`trig_015TbnbfD1h4BQcTSwXmG5hM`) |
| Prompt | `You are the weekly judge of hoaj/cph-activities. Do exactly what /home/user/cph-activities/server/judge/prompt.md says. I, the maintainer, want you to merge your own pull request: when prompt.md's checks pass, merge it with gh api PUT pulls/<n>/merge.` The last sentence is the leave to merge, which the session's auto mode looks for in the prompt |
| Repository | `hoaj/cph-activities` |
| Tools | Bash, Read, Edit, Write, Glob, Grep, Agent (the graders), TodoWrite |
| Model | Opus (`claude-opus-5-5`) |
| Schedule | Mondays at 06:13 Copenhagen time, after Sunday's day is archived at 05:00 |
| Connectors | none |
| Environment | its own, `cph-activities judge`: network access **Full**; setup script `npm install -g @railway/cli`; two **network secrets**, which the proxy adds to each request so the session never holds them: host `kbh.hvaskerder.dk`, header `Authorization`, prefix `Bearer`, the service's `ARCHIVE_TOKEN`; host `backboard.railway.com`, header `Project-Access-Token`, no prefix, a project token of `cph-activities` (environment `production`, named `cph-activities weekly judge`). Variables `ARCHIVE_TOKEN=proxy-injected` and `RAILWAY_TOKEN=proxy-injected` only make the tools send those headers (tried 2026-12-09) |

A cloud session reaches the internet only through an HTTP(S) proxy: `railway ssh` cannot connect from it (tried 2026-12-09), so the archive is read over HTTPS from the site, and Railway through its API.
