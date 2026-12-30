#!/usr/bin/env bash
#
# Posts review findings as inline comments on a PR's diff, in one review.
#
# Usage:
#   GITHUB_EVENT_NUMBER=123 ./scripts/post_inline_comments.sh \
#       --findings-file <path> --commit <sha> --remaining-file <path>
#
# --findings-file is a JSON array of {path, line, body} objects (path and
# line may be null). Findings whose line is in the diff are posted as inline
# comments on <sha>. The rest are written to --remaining-file, in order, for
# the caller to put in the review comment. The remaining file is first
# written with every finding, so a failed post leaves nothing out.
#
# The PR number is pinned to GITHUB_EVENT_NUMBER, and every body goes
# through the same sanitizer as add_comment.sh.
#

set -euo pipefail

FINDINGS_FILE=""
COMMIT=""
REMAINING_FILE=""

require_value() {
  if [[ $# -lt 2 || -z "${2:-}" || "$2" == --* ]]; then
    echo "Error: $1 requires a value" >&2
    exit 1
  fi
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --findings-file)  require_value "$@"; FINDINGS_FILE="$2";  shift 2 ;;
    --commit)         require_value "$@"; COMMIT="$2";         shift 2 ;;
    --remaining-file) require_value "$@"; REMAINING_FILE="$2"; shift 2 ;;
    *)
      echo "Error: unknown argument '$1'" >&2
      exit 1
      ;;
  esac
done

if [[ ! -f "$FINDINGS_FILE" || -z "$REMAINING_FILE" ]]; then
  echo "Usage: $0 --findings-file <path> --commit <sha> --remaining-file <path>" >&2
  exit 1
fi
if ! [[ "$COMMIT" =~ ^[0-9a-f]{40}$ ]]; then
  echo "Error: --commit must be a full commit SHA" >&2
  exit 1
fi
ISSUE="${GITHUB_EVENT_NUMBER:-}"
if ! [[ "$ISSUE" =~ ^[0-9]+$ ]]; then
  echo "Error: GITHUB_EVENT_NUMBER must be a numeric PR number" >&2
  exit 1
fi

REPO="${GITHUB_REPOSITORY:-medusajs/medusa}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
WORK_DIR=$(mktemp -d)
trap 'rm -rf "$WORK_DIR"' EXIT

cp "$FINDINGS_FILE" "$REMAINING_FILE"

gh api "repos/$REPO/pulls/$ISSUE/files" --paginate \
  --jq '.[] | {filename, patch}' > "$WORK_DIR/files.jsonl"

# GitHub rejects the whole review when a comment sits on a line outside the
# diff, so only lines inside a hunk on the new side are posted inline.
jq --slurpfile files "$WORK_DIR/files.jsonl" '
  def hunks: [(.patch // "") | split("\n")[] | select(startswith("@@"))
    | capture("^@@ -[0-9,]+ \\+(?<lines>[0-9,]+) @@")
    | (.lines | split(",") | map(tonumber)) as [$from, $count]
    | {from: $from, to: ($from + ($count // 1) - 1)}];
  ($files | map({key: .filename, value: hunks}) | from_entries) as $diff
  | def inline: . as $f | ($f.path | type) == "string" and ($f.line | type) == "number"
      and any($diff[$f.path][]?; .from <= $f.line and $f.line <= .to);
  {inline: map(select(inline)), remaining: map(select(inline | not))}
' "$FINDINGS_FILE" > "$WORK_DIR/split.json"

if [[ $(jq '.inline | length' "$WORK_DIR/split.json") -eq 0 ]]; then
  echo "No finding is on a line in the diff; nothing to post inline."
  exit 0
fi

SPLIT_FILE="$WORK_DIR/split.json" COMMIT="$COMMIT" SCRIPT_DIR="$SCRIPT_DIR" \
  OUT_FILE="$WORK_DIR/review.json" python3 - <<'PY'
import json, os, sys
sys.path.insert(0, os.environ["SCRIPT_DIR"])
from sanitize_untrusted import render_markdown_param

with open(os.environ["SPLIT_FILE"], encoding="utf-8") as f:
    split = json.load(f)

review = {
    "commit_id": os.environ["COMMIT"],
    "event": "COMMENT",
    "body": "The automated review left inline comments on the lines below. The full review is in the PR conversation.",
    "comments": [
        {"path": c["path"], "line": c["line"], "side": "RIGHT", "body": render_markdown_param(str(c["body"]))}
        for c in split["inline"]
    ],
}
with open(os.environ["OUT_FILE"], "w", encoding="utf-8") as f:
    json.dump(review, f)
PY

gh api -X POST "repos/$REPO/pulls/$ISSUE/reviews" --input "$WORK_DIR/review.json" \
  --jq '"Posted review \(.id) with \(.state) state"'
jq '.remaining' "$WORK_DIR/split.json" > "$REMAINING_FILE"
echo "Posted $(jq '.inline | length' "$WORK_DIR/split.json") inline comment(s) on #$ISSUE."
