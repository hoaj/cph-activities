# What the maintainer's scripts share. Sourced, never run. Only GitHub's REST API (`gh api`): the routine's proxy refuses
# GraphQL.
REPO="${GH_REPO:-hoaj/cph-activities}"
export GH_REPO="$REPO"
# The only person whose issues and comments count. The routine writes as BOT (maintainer-says.yml). Every other call of
# the scripts is made as the maintainer (Claude's GitHub app), and so is a comment that did not come through as BOT, so
# every comment the routine writes carries MARK, and a comment with it is never the maintainer's own (see `human`).
MAINTAINER=hoaj
BOT='hvaskerder-bot[bot]'
MARK='<!-- maintainer -->'
# A routine may push only to claude/ branches.
BRANCH_PREFIX=claude/maintainer-
STATE="$HOME/.maintainer"
WORKING=maintainer-working

# A jq filter on a comment ({user: {login}, body, performed_via_github_app}): written by the maintainer by hand. Not
# through an app (a routine writes as the maintainer through Claude's: this one, the crash fixer, the judge), nor by the
# collector (`<!-- cph-drift -->`, server/src/collect/issues.ts, with the maintainer's token), nor with the marks of the
# routine's (`<!-- maintainer`) or the drift fixer's relay (`drift-fixer: `). maintainer.yml asks the same of a comment
# before it starts the routine.
human() { echo "(.user.login == \"$MAINTAINER\") and (.performed_via_github_app == null) and ((.body // \"\") | (contains(\"<!-- maintainer\") or startswith(\"<!-- cph-drift -->\") or startswith(\"drift-fixer: \")) | not)"; }

# Each write to GitHub gets three tries.
try() { gh "$@" || { sleep "${PAUSE:-5}"; gh "$@"; } || { sleep "${PAUSE:-5}"; gh "$@"; }; }
# A jq filter on a comment: the routine's own, whose marks (asks, waiting) count.
routine() { echo "(.user.login == \"$BOT\" or .user.login == \"$MAINTAINER\")"; }
# Until when maintainer-says.yml may write what is sent now: after that the script writes it itself, and not both do.
until_when() { echo $(($(date +%s) + 85)); }
# arrived <command>: waits until the command prints something, 90 seconds (SAY_TRIES times PAUSE), under the 2 minutes
# a command gets in the routine unless it asks for more.
arrived() {
  local i
  for ((i = 0; i < ${SAY_TRIES:-18}; i++)); do
    sleep "${PAUSE:-5}"
    [ -z "$("$1" 2>/dev/null)" ] || return 0
  done
  return 1
}
# comment <issue> <text>: a comment of the routine's, with MARK, as BOT; returns once it is there, so that what follows
# (a label, the close) comes after it. As the maintainer when it does not come through: a question is never lost.
comment() {
  local id="${SAY_ID:-$(date +%s)-$RANDOM}" issue="$1"
  said() { gh api --paginate "repos/$REPO/issues/$issue/comments?per_page=100" --jq ".[] | select(.user.login == \"$BOT\" and (.body | contains(\"<!-- say $id -->\"))) | .id"; }
  if gh api -X POST "repos/$REPO/dispatches" -f event_type=maintainer-says -f "client_payload[issue]=$1" -f "client_payload[until]=$(until_when)" -f "client_payload[body]=$2

$MARK
<!-- say $id -->" >/dev/null && arrived said; then return 0; fi
  try api -X POST "repos/$REPO/issues/$1/comments" -f body="$2

$MARK" >/dev/null
}
label() { try api -X POST "repos/$REPO/issues/$1/labels" -f "labels[]=$2" >/dev/null; }
# A label the issue does not have answers 404: nothing to take off.
unlabel() { gh api -X DELETE "repos/$REPO/issues/$1/labels/$2" >/dev/null 2>&1 || true; }
# release <issue>: the issue has ended, so the lock goes. KEEP_LOCK=1 (merge, which a deploy's check follows) leaves it
# to the next call of maintainer/next.
release() {
  [ -z "${KEEP_LOCK:-}" ] || return 0
  unlabel "$1" "$WORKING"; [ "$(cat "$STATE/claimed" 2>/dev/null)" != "$1" ] || rm -f "$STATE/claimed"
}
issue_number() { [[ "${1:-}" =~ ^[0-9]{1,6}$ ]]; }
# when <seconds from now>: that time in GitHub's form, 2026-12-18T14:39:55Z (jq: the same on Linux and macOS).
when() { jq -nr --argjson s "$1" 'now + $s | todate'; }
