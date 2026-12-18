import { test, expect } from '../support/fixtures';
import { uniqueName } from '../support/sfClient';
import { LeadPage } from './pages/LeadPage';
import { OpportunityPage } from './pages/OpportunityPage';

/**
 * 영업 파이프라인 E2E
 * UI 조작 결과를 SOQL로 교차 검증한다 (UI ↔ 데이터 일치 여부).
 */
test.describe('영업 파이프라인 E2E', () => {
  test('TC-E2E-01 UI에서 생성한 리드가 DB에 동일하게 저장된다', async ({ page, sf, cleanup }) => {
    const leadPage = new LeadPage(page);
    const company = uniqueName('UI-Company');

    await leadPage.login();
    await leadPage.openNewForm();
    await leadPage.fill({ lastName: 'Park', company });
    await leadPage.save();

    const id = await leadPage.recordIdFromUrl();
    cleanup('Lead', id);

    const [lead] = await sf.query<any>(`SELECT LastName, Company FROM Lead WHERE Id = '${id}'`);
    expect(lead).toMatchObject({ LastName: 'Park', Company: company });
  });

  test('TC-E2E-02 필수값 누락 시 저장되지 않고 오류가 표시된다', async ({ page, sf }) => {
    const leadPage = new LeadPage(page);
    const company = uniqueName('NoLastName');

    await leadPage.login();
    await leadPage.openNewForm();
    await leadPage.fill({ company }); // Last Name 누락
    await leadPage.save();

    await expect(leadPage.validationError).toBeVisible();
    const rows = await sf.query(`SELECT Id FROM Lead WHERE Company = '${company}'`);
    expect(rows).toHaveLength(0); // 레코드가 생성되지 않아야 함
  });

  test('TC-E2E-03 Path에서 단계 변경 시 DB 단계와 확률이 갱신된다', async ({ page, sf, cleanup }) => {
    const name = uniqueName('Opp');
    const oppId = await sf.createRecord('Opportunity', {
      Name: name,
      StageName: 'Prospecting',
      CloseDate: '2027-03-31',
    });
    cleanup('Opportunity', oppId);

    const oppPage = new OpportunityPage(page);
    await oppPage.login();
    await oppPage.openRecord(oppId);
    await expect(oppPage.header(name)).toBeVisible();

    await oppPage.moveToStage('Negotiation/Review');

    await expect
      .poll(async () => (await sf.query<any>(`SELECT StageName FROM Opportunity WHERE Id = '${oppId}'`))[0].StageName)
      .toBe('Negotiation/Review');
    const [opp] = await sf.query<any>(`SELECT Probability FROM Opportunity WHERE Id = '${oppId}'`);
    expect(opp.Probability).toBe(90); // 표준 단계 기본 확률
  });
});
