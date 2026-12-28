# 영업기회 권한 테스트 표

규칙: **영업사원은 다른 팀의 영업기회를 볼 수 없다. 같은 팀 동료는 조회만 할 수 있다.**

테스트는 [`OpportunityVisibilityTest`](../force-app/main/default/classes/OpportunityVisibilityTest.cls)에 있습니다.

## 1. 기본 권한

영업1팀 영업사원 A가 담당하는 영업기회 기준입니다.

| 사용자 | 조회 | 수정 | 테스트 |
|---|---|---|---|
| A (담당자) | 가능 | 가능 | `ownerCanReadAndEdit` |
| 1팀 동료 | 가능 | 불가 | `teammateCanReadButNotEdit` |
| 1팀장 | 가능 | 가능 | `teamLeadCanReadAndEdit` |
| 2팀 영업사원 | 불가 | 불가 | `otherTeamRepHasNoAccess` |
| 2팀장 | 불가 | 불가 | `otherTeamLeadHasNoAccess` |
| 관리자 | 가능 | 가능 | `adminCanReadAndEdit` |

수정이 거부되면 오류만 보지 않고, 관리자로 다시 조회해 값이 그대로인지 확인합니다.

## 2. 권한이 바뀌는 순간

| 상황 | 기대 결과 | 테스트 |
|---|---|---|
| 담당자를 2팀 영업사원으로 변경 | 1팀은 못 보고 2팀은 볼 수 있음 | `changingOwnerMovesAccessToNewTeam` |
| 1팀 동료가 2팀으로 이동 | A의 영업기회를 더 이상 못 봄 | `movingToAnotherTeamRemovesAccess` |

## 3. 다른 길로 새는지

| 경로 | 기대 결과 | 상태 |
|---|---|---|
| ID로 직접 조회 | 결과 없음 | 1번의 모든 테스트가 확인 |
| 건수와 금액 합계 | 다른 팀의 거래가 빠짐 | `summaryExcludesOtherTeam` |
| 본인이 담당하는 고객사에 다른 팀의 거래가 있을 때 | 보이지 않음 | `accountOwnerCannotSeeOtherTeamsOpportunity` |
| 이름으로 검색 | 결과 없음 | 아직 없음. Apex 테스트의 검색은 정해 준 결과만 돌려줘 실제 사용자로 확인해야 함 |
| REST API와 화면 | 내용이 보이지 않음 | 아직 없음. 실제 사용자 2명이 필요함 |

## 4. 테스트가 결함을 잡는지

`scripts/verify-permissions.mjs`가 결함을 하나씩 심고, 맡은 테스트가 실패하는지 확인합니다. org에는 저장하지 않습니다.

| 심은 결함 | 실패해야 하는 테스트 |
|---|---|
| Apex가 공유 규칙을 무시 (`without sharing`) | `summaryExcludesOtherTeam` |
| 같은 팀 공유 규칙이 수정까지 허용 | `teammateCanReadButNotEdit` |
| 고객사 담당자에게 하위 영업기회 조회를 허용 | `accountOwnerCannotSeeOtherTeamsOpportunity` |
| 권한 집합에 모든 영업기회 조회를 허용 | `otherTeamRepHasNoAccess`, `otherTeamLeadHasNoAccess` |

## 정한 기준

| 고민 | 고른 것 | 이유 | 포기한 것 |
|---|---|---|---|
| 다른 팀의 영업기회를 어디까지 가릴까 | 레코드 전체를 숨김 | 실무와 비슷하고, Salesforce 공유 설정이 레코드 단위로 동작함 | [CRM](https://github.com/HyeokiHy/CRM)처럼 고객사와 금액만 가리기 |
| 같은 팀 동료가 수정할 수 있을까 | 조회만 허용 | 담당자가 모르는 사이에 값이 바뀌지 않게 함 | 동료가 대신 처리하는 편의 |
| 역할별 조합을 어디서 확인할까 | Apex 테스트 | 사용자 라이선스 수와 관계없이 여러 역할을 만들 수 있음 | 실제 로그인으로 모든 조합을 확인하기 |
| 결함을 어떻게 심을까 | 실행할 때만 임시로 바꿈 | 결함이 있는 코드를 레포나 org에 남기지 않음 | 결함 전용 브랜치 |
