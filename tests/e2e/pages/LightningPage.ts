import { Page, expect, request } from '@playwright/test';
import { getSession } from '../../support/sfClient';

/**
 * Lightning Experience 공통 동작.
 * 로그인: API Access Token으로 1회용 frontdoor URL을 발급받아(UI Bridge API)
 * CI에서 비밀번호·MFA 없이 UI 세션을 연다.
 * ※ 셀렉터는 사용자 언어가 English인 org 기준이다.
 */
export class LightningPage {
  constructor(protected page: Page) {}

  async login() {
    const { accessToken, instanceUrl } = await getSession();
    const ctx = await request.newContext();
    const res = await ctx.post(`${instanceUrl}/services/oauth2/singleaccess`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      form: { redirect_uri: '/lightning/page/home' },
    });
    if (!res.ok()) {
      throw new Error(`frontdoor URL 발급 실패 (${res.status()}): ${await res.text()}`);
    }
    const { frontdoor_uri } = await res.json();
    await ctx.dispose();

    await this.page.goto(frontdoor_uri);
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
