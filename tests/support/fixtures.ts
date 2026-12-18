import { test as base } from '@playwright/test';
import { SfClient } from './sfClient';

type Fixtures = {
  sf: SfClient;
  /** 테스트 종료 시 삭제할 레코드 등록 */
  cleanup: (sobject: string, id: string) => void;
};

export const test = base.extend<Fixtures>({
  sf: async ({}, use) => {
    const client = await SfClient.create();
    await use(client);
    await client.dispose();
  },
  cleanup: async ({ sf }, use) => {
    const created: Array<[string, string]> = [];
    await use((sobject, id) => created.push([sobject, id]));
    // 자식 → 부모 순으로 지우기 위해 역순 삭제
    for (const [sobject, id] of created.reverse()) {
      await sf.deleteRecord(sobject, id).catch(() => undefined);
    }
  },
});

export { expect } from '@playwright/test';
