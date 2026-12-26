# The website or its collector broke

An issue about the website's server (`server/`, one Railway service `hvaskerder` that serves every city's page, kbh.hvaskerder.dk and svendborg.hvaskerder.dk, and runs their collectors; an issue's subject and a log line's `city` say which): `website: down or not collecting`, `failed: deployment on Railway`, or `collector: <subject>: <kind>` with kind `bug`, `crash`, `timeout`, `input` or `failed`. `prompt.md`'s limits and its scripts hold here too; you end the issue as it says. Read `server/README.md` first: how the collector, its schedule, its issues and the analysis behave.

- **Once a day per subject.** When an issue with the same title was closed in the last 24 hours after a run of yours worked on it, end this one with `maintainer/ask`: a source that fails now and then must not start a fix each time.
- **What you merge here:** a change of nothing but `server/src/`, `server/tests/` and `server/README.md`, and only when no pull request of yours for such an issue was merged in the last 24 hours. A revert of the merge that broke the deployment you always may. Anything else: open the pull request, and `maintainer/ask`.
- **A fault in a skill** (a stack in `skills/<name>/`): fix and merge it as `drift.md`'s step 2 says, under its rules instead of the one above.
- **Railway: what you may do.** Read logs and deployments (`railway logs -s hvaskerder -e production --lines 500`, `railway deployment list -s hvaskerder -e production --json`), and `railway restart -s hvaskerder -e production --yes`, once, for a server that is up but stuck. Nothing else: no variable, no redeploy of an old commit, no volume or service change. **Never read the service's variables** (`railway variables`, `env` or `printenv` under `railway run`): they are production's secrets.
- **Data.** Never run anything against the volume. The collector catches up by itself once it runs: what is due is read from the store.

## 1. What is broken

Read the issue and its comments, the server's log (the collector's events, such as `day_collected`, `analyse_failed`, `analyse_stopped`, and any stack), its deployments, and what the website answers (`https://kbh.hvaskerder.dk/api/days/<today, from 05:00 Copenhagen time>`, its `collectedAt` per source). Then sort it:

| Seen | Usually | Do |
|---|---|---|
| the newest deployment FAILED or CRASHED, or the server restarts in a loop after a merge | the last merge broke the build or the start | step 3: a fix, or a pull request reverting that merge |
| up, but nothing collected for hours, no stack | the collector is stuck | step 2 |
| `collector: <city> analyse: failed`, the log names the endpoint (timeouts, 5xx, 429) | DeepInfra, not the repo; the step waits an hour and tries again by itself | probe it (below); when it is down, `maintainer/later` and change nothing |
| `crash`, `bug`, `failed` with a stack in `server/` | a bug of ours | step 3 |
| `timeout` or `input` of one source | the server asks it something it cannot answer, or waits too briefly; or the skill is at fault | step 3 when it is `server/`, else the skill |

Probe the analysis's endpoint with the real call: the `input` of four events of yesterday's archive (`curl -fsS -H "Authorization: Bearer $ARCHIVE_TOKEN" https://kbh.hvaskerder.dk/api/archive/<yesterday>`), as a JSON array of strings in `/tmp/fix/inputs.json`, then `railway run -s hvaskerder -e production -- bun server/scripts/try-prompt.ts /tmp/fix/inputs.json`. Four answers: the endpoint is fine.

Say what you found with `maintainer/comment` before you change anything.

## 2. A stuck server

Restart it, once. Wait until it answers `/healthz`, then go to step 4.

## 3. A bug in `server/`

Only when the log shows `server/` at fault, and the fix is small and certain: a test that fails without it (in `server/tests/`), the fix for the kind of failure and not only this one case, `cd server && bun run typecheck && bun test`, the review, the pull request and `maintainer/merge`, as in `prompt.md`'s steps 3 to 5. A finding that the fix is risky, or one that needs a variable, a data change or more than a few files: `maintainer/ask`, with the pull request open.

The merge deploys: wait until the newest deployment is `SUCCESS` for the merge's commit (its `meta.commitHash`, every minute, up to 20 minutes). One that FAILED or CRASHED: revert, as `prompt.md` says. None for that commit after 20 minutes: say so, and revert nothing.

## 4. Did it work

Check what the issue was about: the website answers `/api/days/<today>` with fresh data, or the collector's next try of the subject went through (the log's events for it). Wait up to an hour, checking every 5 minutes.

End with `maintainer/later <n> <a date> "<what was broken, the cause, what you did, whether it works now>"` when it should work again by itself (`maintainer/merge` does it after its merge): the issue closes itself once the subject works. With `maintainer/ask` when the cause is outside the repo and the maintainer has to act (DeepInfra, Railway, a source).
