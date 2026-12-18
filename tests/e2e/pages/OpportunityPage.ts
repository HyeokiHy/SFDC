import { expect } from '@playwright/test';
import { LightningPage } from './LightningPage';

export class OpportunityPage extends LightningPage {
  async openRecord(id: string) {
    await this.open(`/lightning/r/Opportunity/${id}/view`);
  }

  header(name: string) {
    return this.page.locator('records-highlights2, .slds-page-header').getByText(name).first();
  }

  /** Path 컴포넌트에서 단계를 선택하고 "Mark as Current Stage" 클릭 */
  async moveToStage(stage: string) {
    await this.page.locator(`a[title="${stage}"]`).first().click();
    await this.page.getByRole('button', { name: /Mark as Current Stage/ }).click();
    await expect(this.toast).toContainText(/Stage changed|success|updated/i);
  }
}
