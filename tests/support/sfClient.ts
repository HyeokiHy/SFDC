import { APIRequestContext, request } from '@playwright/test';

/**
 * Salesforce REST API 헬퍼.
 * - 인증 우선순위
 *   1) SF_ACCESS_TOKEN : 로컬 빠른 실행용 (만료됨)
 *   2) SF_AUTH_URL     : Salesforce CLI 인증 URL(refresh token). api + web scope → API·E2E 모두 가능 (CI 권장)
 *   3) SF_CLIENT_ID/SECRET : Client Credentials Flow. 토큰이 api scope만 받으므로 API 테스트 전용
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

  if (process.env.SF_ACCESS_TOKEN) {
    const loginUrl = required('SF_LOGIN_URL').replace(/\/$/, '');
    cached = { accessToken: process.env.SF_ACCESS_TOKEN, instanceUrl: loginUrl };
    return cached;
  }

  if (process.env.SF_AUTH_URL) {
    // 형식: force://<clientId>:<clientSecret>:<refreshToken>@<instance host>
    const m = process.env.SF_AUTH_URL.trim().match(/^force:\/\/([^:]*):([^:]*):(.+)@([^@]+)$/);
    if (!m) throw new Error('SF_AUTH_URL 형식이 올바르지 않습니다 (force://...@... 형태여야 함).');
    const [, clientId, clientSecret, refreshToken, host] = m;
    const instance = host.startsWith('http') ? host : `https://${host}`;
    cached = await requestToken(instance, {
      grant_type: 'refresh_token',
      client_id: clientId,
      ...(clientSecret ? { client_secret: clientSecret } : {}),
      refresh_token: refreshToken,
    });
    return cached;
  }

  const loginUrl = required('SF_LOGIN_URL').replace(/\/$/, '');
  cached = await requestToken(loginUrl, {
    grant_type: 'client_credentials',
    client_id: required('SF_CLIENT_ID'),
    client_secret: required('SF_CLIENT_SECRET'),
  });
  return cached;
}

async function requestToken(baseUrl: string, form: Record<string, string>): Promise<SfSession> {
  const ctx = await request.newContext();
  const res = await ctx.post(`${baseUrl}/services/oauth2/token`, { form });
  if (!res.ok()) {
    throw new Error(`Salesforce 인증 실패 (${res.status()}): ${await res.text()}`);
  }
  const body = await res.json();
  await ctx.dispose();
  // 진단용: 인증 방식과 발급된 권한 범위만 출력 (토큰 값은 출력하지 않음)
  console.log(`[sf-auth] ${form.grant_type} → scope: ${body.scope ?? '(not returned)'}`);
  return { accessToken: body.access_token, instanceUrl: body.instance_url ?? baseUrl };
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
