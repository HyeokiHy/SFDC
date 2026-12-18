import { Page, expect } from '@playwright/test';
import { getSession } from '../../support/sfClient';

/**
 * Lightning Experience 공통 동작.
 * 로그인은 frontdoor.jsp + Access Token으로 처리해 CI에서 MFA/기기 인증을 우회한다.
 * ※ 셀렉터는 사용자 언어가 English인 org 기준이다.
 */
export class LightningPage {
  constructor(protected page: Page) {}

  async login() {
    const { accessToken, instanceUrl } = await getSession();
    await this.page.goto(
      `${instanceUrl}/secur/frontdoor.jsp?sid=${encodeURIComponent(accessToken)}&retURL=/lightning/page/home`,
    );
    await expect(this.page).toHaveURL(/\/lightning\//, { timeout: 30_000 });
  }

  async open(path: string) {
    const { instanceUrl } = await getSession();
    await this.page.goto(`${instanceUrl.replace('.my.salesforce.com', '.lightning.force.com')}${path}`);
  }

  get toast() {
    return this.page.locator('.forceToastMessage, [role="alert"]').first();
  }

  /** /lightning/r/<Object>/<Id>/view 에서 Id 추출 */
  async recordIdFromUrl(): Promise<string> {
    await expect(this.page).toHaveURL(/\/lightning\/r\/\w+\/\w{15,18}\/view/);
    return this.page.url().match(/\/lightning\/r\/\w+\/(\w{15,18})\/view/)![1];
  }
}
