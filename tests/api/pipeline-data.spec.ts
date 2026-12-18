import { test, expect } from '../support/fixtures';
import { soqlEscape, uniqueName } from '../support/sfClient';

/**
 * 영업 파이프라인 데이터 검증 (REST API + SOQL)
 * UI에서 보이지 않는 필드 값, 자동 계산 값, 필수값 규칙을 검증한다.
 */
test.describe('영업 파이프라인 데이터 검증', () => {
  test('TC-API-01 리드 생성 시 입력값과 기본값이 저장된다', async ({ sf, cleanup }) => {
    const company = uniqueName('Company');
    const id = await sf.createRecord('Lead', {
      LastName: 'Kim',
      Company: company,
      LeadSource: 'Web',
      Email: 'qa.lead@example.com',
    });
    cleanup('Lead', id);

    const [lead] = await sf.query<any>(
      `SELECT Company, LeadSource, Status, IsConverted FROM Lead WHERE Id = '${id}'`,
    );
    expect(lead.Company).toBe(company);
    expect(lead.LeadSource).toBe('Web');
    expect(lead.Status).toBeTruthy(); // org 기본 리드 상태가 채워져야 함
    expect(lead.IsConverted).toBe(false);
  });

  const missingFieldCases = [
    { sobject: 'Lead', fields: { Company: 'No LastName Inc.' }, missing: 'LastName' },
    { sobject: 'Lead', fields: { LastName: 'NoCompany' }, missing: 'Company' },
    { sobject: 'Opportunity', fields: { Name: 'No Stage', CloseDate: '2027-01-31' }, missing: 'StageName' },
    { sobject: 'Opportunity', fields: { Name: 'No Date', StageName: 'Prospecting' }, missing: 'CloseDate' },
  ];

  for (const c of missingFieldCases) {
    test(`TC-API-02 ${c.sobject} 필수값(${c.missing}) 누락 시 저장이 거부된다`, async ({ sf }) => {
      const res = await sf.rawCreate(c.sobject, c.fields);
      expect(res.status()).toBe(400);
      const [error] = await res.json();
      expect(error.errorCode).toBe('REQUIRED_FIELD_MISSING');
      expect(error.fields).toContain(c.missing);
    });
  }

  test('TC-API-03 기회 단계를 Closed Won으로 변경하면 종료/수주 상태가 자동 계산된다', async ({ sf, cleanup }) => {
    const accountId = await sf.createRecord('Account', { Name: uniqueName('Account') });
    cleanup('Account', accountId);
    const oppId = await sf.createRecord('Opportunity', {
      Name: uniqueName('Opp'),
      AccountId: accountId,
      StageName: 'Prospecting',
      CloseDate: '2027-03-31',
      Amount: 50_000_000,
    });
    cleanup('Opportunity', oppId);

    const res = await sf.updateRecord('Opportunity', oppId, { StageName: 'Closed Won' });
    expect(res.status()).toBe(204);

    const [opp] = await sf.query<any>(
      `SELECT IsClosed, IsWon, Probability, ForecastCategoryName FROM Opportunity WHERE Id = '${oppId}'`,
    );
    expect(opp.IsClosed).toBe(true);
    expect(opp.IsWon).toBe(true);
    expect(opp.Probability).toBe(100);
    expect(opp.ForecastCategoryName).toBe('Closed');
  });

  test('TC-API-04 거래처-기회 관계가 정합성 있게 조회된다', async ({ sf, cleanup }) => {
    const accountName = uniqueName('Account');
    const accountId = await sf.createRecord('Account', { Name: accountName });
    cleanup('Account', accountId);
    for (const stage of ['Prospecting', 'Negotiation/Review']) {
      const id = await sf.createRecord('Opportunity', {
        Name: uniqueName('Opp'),
        AccountId: accountId,
        StageName: stage,
        CloseDate: '2027-06-30',
        Amount: 10_000_000,
      });
      cleanup('Opportunity', id);
    }

    const rows = await sf.query<any>(
      `SELECT Account.Name, StageName, Amount FROM Opportunity
       WHERE Account.Name = '${soqlEscape(accountName)}' ORDER BY StageName`,
    );
    expect(rows).toHaveLength(2);
    expect(rows.every((r) => r.Account.Name === accountName)).toBe(true);
    const total = rows.reduce((sum, r) => sum + r.Amount, 0);
    expect(total).toBe(20_000_000);
  });
});
