#!/usr/bin/env bash
#
# Posts a quick-merge or bot-PR review message to Slack.
# Usage:
#   SLACK_WEBHOOK_URL=... ./scripts/notify_slack.sh \
#       --type <team-approved|bot-approved|bot-changes|bot-failed|tripwire> \
#       --pr <number> [--change-type <type>] [--reason <text>]
#
# The PR title, link, and author are read from GitHub, never passed in.
# Exits 0 without posting when SLACK_WEBHOOK_URL is unset.
#

set -euo pipefail

TYPE=""
PR=""
CHANGE_TYPE=""
REASON=""

require_value() {
  if [[ $# -lt 2 || -z "${2:-}" || "$2" == --* ]]; then
    echo "Error: $1 requires a value" >&2
    exit 1
  fi
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --type)        require_value "$@"; TYPE="$2";        shift 2 ;;
    --pr)          require_value "$@"; PR="$2";          shift 2 ;;
    --change-type) require_value "$@"; CHANGE_TYPE="$2"; shift 2 ;;
    --reason)      require_value "$@"; REASON="$2";      shift 2 ;;
    *)
      echo "Error: unknown argument '$1'" >&2
      exit 1
      ;;
  esac
done

if ! [[ "$PR" =~ ^[0-9]+$ ]]; then
  echo "Error: --pr must be a numeric PR number" >&2
  exit 1
fi

case "$TYPE" in
  team-approved) HEADER="Team PR auto-approved" ;;
  bot-approved)  HEADER="Automated PR: initial approval" ;;
  bot-changes)   HEADER="Automated PR: requires changes" ;;
  bot-failed)    HEADER="Automated PR: review failed" ;;
  tripwire)      HEADER="Bot approval dismissed" ;;
  *)
    echo "Error: unknown --type '$TYPE'" >&2
    exit 1
    ;;
esac

if [[ -z "${SLACK_WEBHOOK_URL:-}" ]]; then
  echo "::warning::SLACK_WEBHOOK_URL is not set; skipping the $TYPE message for #$PR."
  exit 0
fi

REPO="${GITHUB_REPOSITORY:-medusajs/medusa}"

# Titles are attacker-controlled: strip control chars, neutralise the
# characters Slack mrkdwn uses for links, and cap the length.
PR_JSON=$(gh api "repos/$REPO/pulls/$PR" --jq '{
  url: .html_url,
  author: .user.login,
  title: (.title | gsub("[[:cntrl:]]"; " ") | gsub("[<>|&]"; " ") | .[0:200])
}')

clean() {
  printf '%s' "$1" | tr -d '\000-\037' | tr '<>|&' '    ' | cut -c1-300
}

FAILURE_REASON=""
if [[ -n "$REASON" ]]; then
  FAILURE_REASON=" ($(clean "$REASON"))"
fi

case "$TYPE" in
  team-approved) DETAIL="*Type:* $(clean "$CHANGE_TYPE")"$'\n'"medusa-os-bot approved it after the automated review. The author merges it." ;;
  bot-approved)  DETAIL="Passed its first automated review (\`initial-approval\`)." ;;
  bot-changes)   DETAIL="Its first automated review asked for changes or more information." ;;
  bot-failed)    DETAIL="The automated review didn't complete$FAILURE_REASON. It needs a manual look." ;;
  tripwire)      DETAIL="medusa-os-bot approved a PR that doesn't qualify for a quick merge, so the approval was dismissed."$'\n'"*Why:* $(clean "$REASON")" ;;
esac

PAYLOAD=$(jq -n --arg header "$HEADER" --arg detail "$DETAIL" --argjson pr "$PR_JSON" --arg number "$PR" '{
  blocks: [
    {type: "header", text: {type: "plain_text", text: $header}},
    {type: "section", text: {type: "mrkdwn", text: "<\($pr.url)|#\($number) — \($pr.title)>\n*Author:* \($pr.author)"}},
    {type: "section", text: {type: "mrkdwn", text: $detail}},
    {type: "actions", elements: [
      {type: "button", text: {type: "plain_text", text: "View PR"}, style: "primary", url: $pr.url}
    ]}
  ]
}')

curl -sS --fail --max-time 30 -X POST -H "Content-Type: application/json" \
  --data "$PAYLOAD" "$SLACK_WEBHOOK_URL" >/dev/null
echo "Posted the $TYPE message for #$PR to Slack."
