# What next, open-pr, stop and verify share. Sourced, never run.
REPO="${GH_REPO:-hoaj/cph-activities}"
export GH_REPO="$REPO"
# The drift fixer's branches: claude/, since a routine may push to no other branch unless told so.
BRANCH_PREFIX=claude/drift-fixer-

# kind_of <title> <labels, one a line>: sets kind (drift|check), skill and failure. Returns 1 for a title or label the
# fixer does not take, and 2 for a site that blocks GitHub's runner, which no fix changes.
kind_of() {
  local fingerprint='^cph-activities:([a-z0-9-]+):[][A-Za-z0-9 ./_:{}$*?=,-]+$' # no quotes, backticks, parentheses, ; & | < >
  local failed='^check: cph-activities:([a-z0-9-]+): the daily check failed \(([a-z]+)\)$'
  kind=; skill=; failure=
  if [[ "$1" =~ $fingerprint ]] && grep -qxF drift <<<"$2"; then
    kind=drift; skill="${BASH_REMATCH[1]}"
  elif [[ "$1" =~ $failed ]]; then
    kind=check; skill="${BASH_REMATCH[1]}"; failure="${BASH_REMATCH[2]}"
    [ "$failure" != blocked ] || return 2
  else return 1; fi
}

# check_repo <folder> <arguments of check>: installs (75 when that fails), typechecks and checks the skill there; prints
# check's envelope on stdout, the rest on stderr.
check_repo() {
  local dir="$1"; shift
  ( cd "$dir/skills/$skill/cli" && { bun install --frozen-lockfile >&2 || exit 75; } &&
      bun node_modules/typescript/bin/tsc --noEmit -p . >&2 &&
      SITE_CLI_NONINTERACTIVE=1 SITE_CLI_CHROME="${SITE_CLI_CHROME:-/usr/bin/google-chrome}" timeout -k 30 300 xvfb-run -a bun src/main.ts check "$@" )
}
blocked() { jq -e '.error.blocked // empty' "$1" >/dev/null 2>&1; }
prints() { jq -c '[.. | .fingerprint? // empty]' "$1" 2>/dev/null || echo null; }
timed_out() { [ "$1" = 124 ] || [ "$1" = 137 ]; }

# reproduces <check's exit code> <envelope>: whether main's check fails with this issue (kind, failure, title).
reproduces() {
  if [ "$kind" = drift ]; then prints "$2" | jq -e --arg t "$title" 'index($t) != null' >/dev/null 2>&1
  elif [ "$failure" = timeout ]; then timed_out "$1"
  else jq -e --arg k "$failure" '.error.kind == $k' "$2" >/dev/null 2>&1; fi
}
