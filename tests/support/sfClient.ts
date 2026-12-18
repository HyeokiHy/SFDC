import { APIRequestContext, request } from '@playwright/test';

/**
 * Salesforce REST API 헬퍼.
 * - 인증: SF_ACCESS_TOKEN이 있으면 그대로 사용, 없으면 Client Credentials Flow로 발급
 * - 테스트 데이터 생성/정리와 SOQL 검증에 사용
 */
const API_VERSION = process.env.SF_API_VERSION ?? 'v62.0';

export interface SfSession {
  accessToken: string;
  instanceUrl: string;
}

let cached: SfSession | undefined;

export async function getSession(): Promise<SfSession> {
  if (cached) return cached;
  const loginUrl = required('SF_LOGIN_URL').replace(/\/$/, '');

  if (process.env.SF_ACCESS_TOKEN) {
    cached = { accessToken: process.env.SF_ACCESS_TOKEN, instanceUrl: loginUrl };
    return cached;
  }

  const ctx = await request.newContext();
  const res = await ctx.post(`${loginUrl}/services/oauth2/token`, {
    form: {
      grant_type: 'client_credentials',
      client_id: required('SF_CLIENT_ID'),
      client_secret: required('SF_CLIENT_SECRET'),
      scope: 'api web', // UI 세션(frontdoor) 발급에 web scope 필요
    },
  });
  if (!res.ok()) {
    throw new Error(`Salesforce 인증 실패 (${res.status()}): ${await res.text()}`);
  }
  const body = await res.json();
  await ctx.dispose();
  // 진단용: 발급된 토큰의 권한 범위만 출력 (토큰 값은 출력하지 않음)
  console.log(`[sf-auth] granted scope: ${body.scope ?? '(not returned)'}`);
  cached = { accessToken: body.access_token, instanceUrl: body.instance_url };
  return cached;
}

export class SfClient {
  private constructor(private ctx: APIRequestContext, readonly session: SfSession) {}

  static async create(): Promise<SfClient> {
    const session = await getSession();
    const ctx = await request.newContext({
      baseURL: `${session.instanceUrl}/services/data/${API_VERSION}/`,
      extraHTTPHeaders: { Authorization: `Bearer ${session.accessToken}` },
    });
    return new SfClient(ctx, session);
  }

  /** 레코드 생성 후 Id 반환 */
  async createRecord(sobject: string, fields: Record<string, unknown>): Promise<string> {
    const res = await this.ctx.post(`sobjects/${sobject}`, { data: fields });
    if (res.status() !== 201) {
      throw new Error(`${sobject} 생성 실패 (${res.status()}): ${await res.text()}`);
    }
    return (await res.json()).id;
  }

  /** 원본 응답이 필요한 부정 테스트용 */
  rawCreate(sobject: string, fields: Record<string, unknown>) {
    return this.ctx.post(`sobjects/${sobject}`, { data: fields });
  }

  async updateRecord(sobject: string, id: string, fields: Record<string, unknown>) {
    return this.ctx.patch(`sobjects/${sobject}/${id}`, { data: fields });
  }

  async deleteRecord(sobject: string, id: string): Promise<void> {
    await this.ctx.delete(`sobjects/${sobject}/${id}`);
  }

  async query<T = Record<string, unknown>>(soql: string): Promise<T[]> {
    const res = await this.ctx.get('query', { params: { q: soql } });
    if (!res.ok()) {
      throw new Error(`SOQL 실패 (${res.status()}): ${await res.text()}\n${soql}`);
    }
    return (await res.json()).records as T[];
  }

  async dispose() {
    await this.ctx.dispose();
  }
}

/** SOQL 문자열 리터럴 이스케이프 */
export const soqlEscape = (v: string) => v.replace(/\\/g, '\\\\').replace(/'/g, "\\'");

/** 테스트 데이터 식별용 접두어 (정리 쿼리에 사용) */
export const uniqueName = (prefix: string) =>
  `QA-${prefix}-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

function required(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`환경변수 ${name}가 필요합니다. .env.example을 참고하세요.`);
  return v;
}
