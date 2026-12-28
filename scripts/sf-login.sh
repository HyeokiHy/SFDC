#!/usr/bin/env bash
# Salesforce CLI를 qa 별칭으로 로그인한다. 토큰 값은 출력하지 않는다.
set -euo pipefail

if [ -n "${SF_AUTH_URL:-}" ]; then
  printf '%s' "$SF_AUTH_URL" | sf org login sfdx-url --sfdx-url-stdin --alias qa >/dev/null
else
  response=$(curl -sS --fail-with-body "${SF_LOGIN_URL%/}/services/oauth2/token" \
    --data-urlencode grant_type=client_credentials \
    --data-urlencode "client_id=$SF_CLIENT_ID" \
    --data-urlencode "client_secret=$SF_CLIENT_SECRET")
  token=$(jq -r .access_token <<<"$response")
  [ -n "${GITHUB_ACTIONS:-}" ] && echo "::add-mask::$token"
  SF_ACCESS_TOKEN="$token" sf org login access-token \
    --instance-url "$(jq -r .instance_url <<<"$response")" --alias qa --no-prompt >/dev/null
fi
echo "Salesforce CLI 로그인 완료"
