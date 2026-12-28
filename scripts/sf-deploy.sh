#!/usr/bin/env bash
# org에 배포한다. CLI의 기본 출력에는 사용자명이 들어 있고 Actions 로그는 공개되므로, 결과만 골라 출력한다.
set -uo pipefail

output=$(sf project deploy start "$@" --target-org qa --json 2>/dev/null)
code=$?
jq -r '
  if .result.details then
    "상태: \(.result.status), 구성요소 \(.result.numberComponentsDeployed)/\(.result.numberComponentsTotal), 테스트 \(.result.numberTestsCompleted)/\(.result.numberTestsTotal)",
    ([.result.details.componentFailures] | flatten | .[] | select(. != null) | "  \(.fullName): \(.problem)"),
    ([.result.details.runTestResult.failures] | flatten | .[] | select(. != null) | "  \(.methodName): \(.message)")
  else "배포 실패: \(.name // "알 수 없는 오류")" end' <<<"$output" || code=1
exit $code
