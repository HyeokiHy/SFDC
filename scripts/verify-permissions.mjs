/**
 * 권한 설정과 Apex 테스트를 org에 저장하지 않고 검증한다 (deploy --dry-run).
 * 1) 올바른 설정에서는 모든 테스트가 통과해야 한다.
 * 2) 결함을 하나씩 심으면, 그 결함을 맡은 테스트가 실패해야 한다.
 */
import { execFile } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const TEST_CLASS = 'OpportunityVisibilityTest';
const EXPECTED_TESTS = (
  readFileSync(`force-app/main/default/classes/${TEST_CLASS}.cls`, 'utf8').match(/@IsTest\s+static void/g) ?? []
).length;

const replace = (file, from, to) => (dir) => {
  const path = join(dir, 'force-app/main/default', file);
  const before = readFileSync(path, 'utf8');
  if (!before.includes(from)) throw new Error(`결함을 심을 곳을 찾지 못했습니다: ${file}`);
  writeFileSync(path, before.replace(from, to));
};

const defects = [
  {
    name: 'Apex가 공유 규칙을 무시 (without sharing)',
    plant: replace('classes/OpportunitySummary.cls', 'public with sharing class', 'public without sharing class'),
    caughtBy: ['summaryExcludesOtherTeam'],
  },
  {
    name: '같은 팀 공유 규칙이 수정까지 허용',
    plant: replace(
      'sharingRules/Opportunity.sharingRules-meta.xml',
      '<accessLevel>Read</accessLevel>',
      '<accessLevel>Edit</accessLevel>',
    ),
    caughtBy: ['teammateCanReadButNotEdit'],
  },
  {
    name: '고객사 담당자에게 하위 영업기회 조회를 허용',
    plant: replace(
      'roles/Sales_Team2_Rep.role-meta.xml',
      '<opportunityAccessLevel>None</opportunityAccessLevel>',
      '<opportunityAccessLevel>Read</opportunityAccessLevel>',
    ),
    caughtBy: ['accountOwnerCannotSeeOtherTeamsOpportunity'],
  },
  {
    name: '권한 집합에 모든 영업기회 조회를 허용',
    plant: replace(
      'permissionsets/Sales_Opportunity.permissionset-meta.xml',
      '<object>Opportunity</object>\n        <viewAllRecords>false</viewAllRecords>',
      '<object>Opportunity</object>\n        <viewAllRecords>true</viewAllRecords>',
    ),
    caughtBy: ['otherTeamRepHasNoAccess', 'otherTeamLeadHasNoAccess'],
  },
];

function dryRun(plant) {
  const dir = mkdtempSync(join(tmpdir(), 'sf-verify-'));
  cpSync('sfdx-project.json', join(dir, 'sfdx-project.json'));
  cpSync('force-app', join(dir, 'force-app'), { recursive: true });
  plant?.(dir);
  const args = [
    'project', 'deploy', 'start', '--dry-run', '--source-dir', 'force-app', '--target-org', 'qa',
    '--test-level', 'RunSpecifiedTests', '--tests', TEST_CLASS, '--wait', '20', '--json',
  ];
  return new Promise((resolve, reject) => {
    execFile('sf', args, { cwd: dir, maxBuffer: 64 * 1024 * 1024 }, (_error, stdout, stderr) => {
      rmSync(dir, { recursive: true, force: true });
      try {
        const output = JSON.parse(stdout);
        const details = output.result?.details;
        if (!details) throw new Error(output.message ?? stderr);
        const list = (v) => (v ? [v].flat() : []);
        resolve({
          componentErrors: list(details.componentFailures).map((f) => `${f.fullName}: ${f.problem}`),
          testsRun: Number(details.runTestResult?.numTestsRun ?? 0),
          failures: list(details.runTestResult?.failures).map((f) => ({ method: f.methodName, message: f.message })),
          success: output.result.success === true,
        });
      } catch (e) {
        reject(new Error(`검증 실행 결과를 읽지 못했습니다: ${e.message}`));
      }
    });
  });
}

let ok = true;
const report = (passed, line, details = []) => {
  ok &&= passed;
  console.log(`${passed ? '✓' : '✗'} ${line}`);
  details.forEach((d) => console.log(`    ${d}`));
};

const base = await dryRun();
report(
  base.success && base.testsRun === EXPECTED_TESTS,
  `올바른 설정: ${base.testsRun - base.failures.length}/${EXPECTED_TESTS} 통과`,
  [...base.componentErrors, ...base.failures.map((f) => `${f.method}: ${f.message}`)],
);

if (ok) {
  for (const defect of defects) {
    const result = await dryRun(defect.plant);
    const failed = result.failures.map((f) => f.method);
    // 배포 오류로 실패한 것은 테스트가 결함을 잡은 것이 아니다.
    const caught = result.componentErrors.length === 0 && defect.caughtBy.every((m) => failed.includes(m));
    report(caught, `결함: ${defect.name}`, [
      ...result.componentErrors,
      `실패한 테스트: ${failed.join(', ') || '없음'}`,
    ]);
  }
}
process.exit(ok ? 0 : 1);
