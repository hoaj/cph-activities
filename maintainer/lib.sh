# What the maintainer's scripts share. Sourced, never run. Only GitHub's REST API (`gh api`): the routine's proxy refuses
# GraphQL.
REPO="${GH_REPO:-hoaj/cph-activities}"
export GH_REPO="$REPO"
# The only person whose issues and comments count. In the routine the scripts act as them too (Claude's GitHub app), so
# every comment the routine writes carries MARK, and a comment with it is never the maintainer's own (see `human`).
MAINTAINER=hoaj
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
# comment <issue> <text>: a comment of the routine's, with MARK.
comment() { try api -X POST "repos/$REPO/issues/$1/comments" -f body="$2

$MARK" >/dev/null; }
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
