import { expect } from '@playwright/test';
import { LightningPage } from './LightningPage';

export class LeadPage extends LightningPage {
  private get modal() {
    return this.page.getByRole('dialog').filter({ hasText: 'New Lead' });
  }

  async openNewForm() {
    await this.open('/lightning/o/Lead/new');
    await expect(this.modal).toBeVisible();
  }

  async fill(fields: { lastName?: string; company?: string }) {
    if (fields.lastName) await this.modal.getByRole('textbox', { name: /Last Name/ }).fill(fields.lastName);
    if (fields.company) await this.modal.getByRole('textbox', { name: /Company/ }).fill(fields.company);
  }

  async save() {
    await this.modal.getByRole('button', { name: 'Save', exact: true }).click();
  }

  /** 필수값 누락 시 표시되는 오류 */
  get validationError() {
    return this.modal.getByText(/Complete this field|We hit a snag|These required fields must be completed/).first();
  }
}
