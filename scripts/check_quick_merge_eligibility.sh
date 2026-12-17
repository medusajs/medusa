#!/usr/bin/env bash
#
# Checks whether a team PR qualifies for a quick-merge approval from the bot.
# Usage: ./scripts/check_quick_merge_eligibility.sh <pr_number>
#
# Prints {"eligible": bool, "type": "docs|bug|chore|deps"|null, "reason": str,
# "head_sha": str} on stdout. Exits 0 when eligible, 1 when not, 2 on error.
#
# A PR qualifies when all of these hold:
#   - it's open, not a draft, targets develop, and comes from a branch in this repo
#   - its author is listed in .github/teams.yml, isn't a bot, and is an org member
#   - it changes nothing under .github/ or scripts/, and no CODEOWNERS file
#   - its type is docs (only docs paths), deps (only package.json, yarn.lock
#     and changesets), or bug/chore from a fix/ or chore/ branch
#   - every package.json change is a patch or minor bump of an existing dependency,
#     and yarn.lock only changes alongside such a bump
#

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO="${GITHUB_REPOSITORY:-medusajs/medusa}"
PR="${1:-}"
HEAD_SHA=""

emit() {
  jq -cn --argjson eligible "$1" --arg type "$2" --arg reason "$3" --arg head_sha "$HEAD_SHA" \
    '{eligible: $eligible, type: (if $type == "" then null else $type end), reason: $reason, head_sha: $head_sha}'
}

reject() {
  emit false "" "$1"
  exit 1
}

trap 'emit false "" "eligibility check errored"; exit 2' ERR

if ! [[ "$PR" =~ ^[0-9]+$ ]]; then
  echo "Usage: $0 <pr_number>" >&2
  exit 2
fi

read -r STATE DRAFT BASE_REF HEAD_REPO HEAD_SHA HEAD_REF AUTHOR AUTHOR_TYPE ASSOCIATION < <(
  gh api "repos/$REPO/pulls/$PR" --jq '[.state, .draft, .base.ref, (.head.repo.full_name // ""), .head.sha, .head.ref, .user.login, .user.type, .author_association] | @tsv'
)

[[ "$STATE" == "open" ]] || reject "PR is not open"
[[ "$DRAFT" == "false" ]] || reject "PR is a draft"
[[ "$BASE_REF" == "develop" ]] || reject "PR doesn't target develop"
[[ "$HEAD_REPO" == "$REPO" ]] || reject "PR comes from a fork"
[[ "$AUTHOR_TYPE" == "User" && "$AUTHOR" != *"[bot]" ]] || reject "author is a bot"
TEAMS_FILE="${TEAMS_FILE:-$SCRIPT_DIR/../.github/teams.yml}" bash "$SCRIPT_DIR/is_team_member.sh" "$AUTHOR" \
  || reject "author isn't listed in .github/teams.yml"
[[ "$ASSOCIATION" == "MEMBER" || "$ASSOCIATION" == "OWNER" ]] || reject "author isn't an org member"

FILES=$(gh api --paginate "repos/$REPO/pulls/$PR/files?per_page=100" \
  --jq '.[] | [.status, .filename, (.previous_filename // "")] | @tsv')
[[ -n "$FILES" ]] || reject "PR changes no files"
# The files endpoint stops at 3000 entries, so a longer list can't be checked.
if [[ $(wc -l <<<"$FILES") -ge 3000 ]]; then
  reject "PR changes too many files to check"
fi

is_excluded() {
  [[ "$1" == .github/* || "$1" == scripts/* || "$1" == CODEOWNERS || "$1" == */CODEOWNERS ]]
}
is_docs() {
  [[ "$1" == www/* || "$1" == .changeset/* || "$1" =~ ^packages/.+/(README|AGENTS)\.md$ ]]
}
is_deps() {
  [[ "$1" == package.json || "$1" == */package.json || "$1" == yarn.lock || "$1" == .changeset/* ]]
}

ALL_DOCS=true
ALL_DEPS=true
CHANGES_LOCKFILE=false
PACKAGE_JSONS=()
while IFS=$'\t' read -r STATUS FILE PREVIOUS; do
  for P in "$FILE" "$PREVIOUS"; do
    [[ -n "$P" ]] || continue
    is_excluded "$P" && reject "PR changes an excluded path: $P"
    is_docs "$P" || ALL_DOCS=false
    is_deps "$P" || ALL_DEPS=false
  done
  if [[ "$FILE" == package.json || "$FILE" == */package.json || "$PREVIOUS" == */package.json ]]; then
    [[ "$STATUS" == "modified" ]] || reject "PR adds, removes, or renames a package.json: $FILE"
    PACKAGE_JSONS+=("$FILE")
  fi
  if [[ "$FILE" == yarn.lock ]]; then
    CHANGES_LOCKFILE=true
  fi
done <<<"$FILES"

# The range check below only covers package.json, so a lockfile change on
# its own could swap in any version.
if [[ "$CHANGES_LOCKFILE" == "true" && ${#PACKAGE_JSONS[@]} -eq 0 ]]; then
  reject "PR changes yarn.lock without a package.json version bump"
fi

if [[ "$ALL_DOCS" == "true" ]]; then
  TYPE=docs
elif [[ "$ALL_DEPS" == "true" && ${#PACKAGE_JSONS[@]} -gt 0 ]]; then
  TYPE=deps
elif [[ "$HEAD_REF" == fix/* ]]; then
  TYPE=bug
elif [[ "$HEAD_REF" == chore/* ]]; then
  TYPE=chore
else
  reject "branch prefix doesn't qualify (only fix/ and chore/ branches, or docs-only and dependency-only PRs)"
fi

# Any package.json change, in any PR type, must only bump versions of
# dependencies already in use, within the same major (same minor for 0.x).
if [[ ${#PACKAGE_JSONS[@]} -gt 0 ]]; then
  MERGE_BASE=$(gh api "repos/$REPO/compare/$BASE_REF...$HEAD_SHA" --jq '.merge_base_commit.sha')
  for FILE in "${PACKAGE_JSONS[@]}"; do
    OLD=$(gh api -H "Accept: application/vnd.github.raw+json" "repos/$REPO/contents/$FILE?ref=$MERGE_BASE")
    NEW=$(gh api -H "Accept: application/vnd.github.raw+json" "repos/$REPO/contents/$FILE?ref=$HEAD_SHA")
    VIOLATION=$(jq -rn --argjson o "$OLD" --argjson n "$NEW" '
      def sections: ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies", "resolutions"];
      def parse: [capture("^(?<p>[~^]?)(?<maj>0|[1-9][0-9]*)\\.(?<min>0|[1-9][0-9]*)\\.(?<pat>0|[1-9][0-9]*)$")
        | {p, maj: (.maj | tonumber), min: (.min | tonumber), pat: (.pat | tonumber)}] | .[0];
      def bump_ok($from; $to):
        ($from | parse) as $a | ($to | parse) as $b
        | $a != null and $b != null and $a.p == $b.p and $a.maj == $b.maj
          and ($a.maj != 0 or $a.min == $b.min)
          and ([$b.min, $b.pat] > [$a.min, $a.pat]);
      if ($o | delpaths([sections[] | [.]])) != ($n | delpaths([sections[] | [.]])) then
        "changes fields other than dependency versions"
      else
        first(
          sections[] as $s
          | ($o[$s] // {}) as $od | ($n[$s] // {}) as $nd
          | if ($od | keys) != ($nd | keys) then "adds or removes a dependency in \($s)"
            else ($od | keys[]) as $k
              | select($od[$k] != $nd[$k])
              | select(bump_ok($od[$k]; $nd[$k]) | not)
              | "\($k) \($od[$k]) -> \($nd[$k]) is not a patch or minor bump"
            end
        ) // ""
      end
    ')
    [[ -z "$VIOLATION" ]] || reject "$FILE $VIOLATION"
  done
fi

emit true "$TYPE" "qualifies as $TYPE"
