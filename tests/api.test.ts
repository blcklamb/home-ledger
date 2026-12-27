import { createHash, randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApi, type Api } from '../server/api.ts';
import type { GoogleClaims } from '../server/auth.ts';
import type { Store } from '../server/store.ts';
import { memoryStore } from './support/memory-store.ts';

const CLIENT_ID = 'ledger.apps.googleusercontent.com';
const START = new Date('2026-12-27T03:00:00Z');
let now: Date;
let store: Store;
let api: Api;
let claims: Record<string, GoogleClaims>;

function googleClaims(who: string, patch: Partial<GoogleClaims> = {}): GoogleClaims {
  return {
    aud: CLIENT_ID, iss: 'https://accounts.google.com', sub: `sub-${who}`,
    email: `${who}@example.com`, email_verified: 'true',
    exp: String(START.getTime() / 1000 + 3600), ...patch,
  };
}

beforeEach(() => {
  now = START;
  store = memoryStore();
  claims = { owner: googleClaims('owner'), partner: googleClaims('partner') };
  api = createApi({
    store, clientId: CLIENT_ID, now: () => now, randomToken: () => randomUUID() + randomUUID(),
    hash: (value) => createHash('sha256').update(value).digest('hex'),
    fetchClaims: (idToken) => claims[idToken] ?? null,
  });
});

function call(body: unknown): any { return api(JSON.stringify(body)); }
function login(who: string): string {
  const result = call({ action: 'login', idToken: who });
  expect(result.ok).toBe(true);
  return result.data.token;
}
function add(token: string, patch: object = {}) {
  return call({
    action: 'addTransaction', token, requestId: randomUUID(), date: '2026-12-27',
    amount: 12_500, category: '장보기', merchant: '망원시장', ...patch,
  });
}

describe('구글 로그인', () => {
  it('허용된 계정은 로그인하고 이후 요청에서 본인으로 식별된다', () => {
    expect(call({ action: 'me', token: login('owner') }).data).toEqual({ id: 'owner', role: 'owner' });
  });

  it.each([
    ['허용 목록에 없는 계정', { email: 'stranger@example.com', sub: 'x' }],
    ['다른 앱에서 발급한 토큰', { aud: 'other.apps.googleusercontent.com' }],
    ['구글이 발급하지 않은 토큰', { iss: 'https://evil.example' }],
    ['만료 시각과 현재 시각이 같은 토큰', { exp: String(START.getTime() / 1000) }],
    ['이메일이 확인되지 않은 계정', { email_verified: 'false' }],
  ])('%s은 거부한다', (_name, patch) => {
    claims.bad = googleClaims('owner', patch);
    expect(call({ action: 'login', idToken: 'bad' })).toMatchObject({ ok: false, error: { code: 'LOGIN_DENIED' } });
    expect(store.tokens.all()).toHaveLength(0);
  });

  it('첫 로그인 뒤에는 이메일이 바뀌어도 sub로 식별한다', () => {
    login('owner');
    claims.renamed = googleClaims('owner', { email: 'new@example.com' });
    expect(call({ action: 'me', token: login('renamed') }).data.id).toBe('owner');
  });

  it('같은 이메일이라도 등록된 sub와 다르면 거부한다', () => {
    login('owner');
    claims.reused = googleClaims('owner', { sub: 'different' });
    expect(call({ action: 'login', idToken: 'reused' }).ok).toBe(false);
  });

  it('시트에는 토큰 원문을 저장하지 않는다', () => {
    const token = login('owner');
    expect(JSON.stringify(store.tokens.all())).not.toContain(token);
  });

  it('세션은 30일이 되는 순간 만료된다', () => {
    const token = login('owner');
    now = new Date(START.getTime() + 30 * 86_400_000 - 1);
    expect(call({ action: 'me', token }).ok).toBe(true);
    now = new Date(START.getTime() + 30 * 86_400_000);
    expect(call({ action: 'me', token }).error.code).toBe('UNAUTHORIZED');
  });

  it('로그아웃한 세션은 다시 쓸 수 없다', () => {
    const token = login('owner');
    call({ action: 'logout', token });
    expect(call({ action: 'me', token }).error.code).toBe('UNAUTHORIZED');
  });
});

describe('거래 저장', () => {
  it('분류의 기본 공개 범위를 적용하고 월별로 돌려준다', () => {
    const token = login('owner');
    add(token);
    add(token, { date: '2027-01-01', amount: 9_000 });
    const list = call({ action: 'listTransactions', token, month: '2026-12' }).data;
    expect(list.transactions).toHaveLength(1);
    expect(list.transactions[0]).toMatchObject({ amount: 12_500, scope: '공동', merchant: '망원시장' });
  });

  it.each([
    ['장보기', '공동'], ['외식·배달', '공동'], ['카페·간식', '공동'], ['생활용품', '공동'],
    ['월세·이자', '공동'], ['공과금', '공동'], ['데이트', '공동'], ['여행', '공동'],
    ['교통', '개인'], ['통신', '개인'], ['OTT·구독', '개인'], ['보장보험료', '개인'],
    ['쇼핑·미용', '개인'], ['의료·건강', '개인'], ['자기계발·취미', '개인'], ['경조사·선물', '개인'], ['용돈', '개인'],
  ])('%s의 기본 공개 범위는 %s이다', (category, scope) => {
    expect(add(login('owner'), { category }).ok).toBe(true);
    expect(store.transactions.all()[0]).toMatchObject({ category, scope });
  });

  it.each(['생활·식비', '데이트·여행', '통신·교통'])(
    '나누기 전 분류 %s로는 새로 저장할 수 없지만 기존 내역은 그대로 보인다', (category) => {
      const token = login('owner');
      expect(add(token, { category }).error.code).toBe('INVALID_INPUT');
      store.transactions.append({
        id: 'before-split', date: '2026-12-27', amount: 500, category, scope: '공동',
        memberId: 'owner', merchant: '', memo: '', source: '단축어',
      });
      const list = call({ action: 'listTransactions', token, month: '2026-12' }).data;
      expect(list.transactions).toMatchObject([{ category, amount: 500 }]);
    });

  it('날짜가 없으면 한국 시간의 오늘로 저장한다', () => {
    const token = login('owner');
    now = new Date('2026-12-31T15:00:00Z');
    add(token, { date: undefined });
    expect(store.transactions.all()[0]?.date).toBe('2027-01-01');
  });

  it('같은 요청을 다시 보내도 한 번만 저장한다', () => {
    const token = login('owner');
    const requestId = randomUUID();
    expect(add(token, { requestId }).data.duplicate).toBe(false);
    expect(add(token, { requestId }).data.duplicate).toBe(true);
    expect(store.transactions.all()).toHaveLength(1);
  });

  it.each([['500', 500], [' 12,500 ', 12_500], ['12500원', 12_500], ['1,000,000,000', 1_000_000_000]])(
    '단축어가 글자로 보낸 금액 %j을 숫자 %i로 저장한다', (amount, expected) => {
      expect(add(login('owner'), { amount }).ok).toBe(true);
      expect(store.transactions.all()[0]?.amount).toBe(expected);
    });

  it.each([undefined, null, '', '  '])('금액이 %j이면 값이 전달되지 않았다고 알려준다', (amount) => {
    const result = add(login('owner'), { amount });
    expect(result.error).toEqual({ code: 'INVALID_INPUT', message: '금액이 비어 있습니다. 단축어라면 amount 값에 입력 결과를 연결해 주세요' });
    expect(store.transactions.all()).toHaveLength(0);
  });

  it.each([
    ['0원', { amount: 0 }], ['음수', { amount: -1 }], ['소수', { amount: 10.5 }],
    ['숫자가 아닌 금액', { amount: '만원' }], ['소수 문자', { amount: '10.5' }], ['음수 문자', { amount: '-500' }],
    ['잘못 끊은 쉼표', { amount: '1,2' }], ['지수 표기', { amount: '1e3' }], ['목록 금액', { amount: [500] }],
    ['한도 초과', { amount: 1_000_000_001 }], ['한도 초과 문자', { amount: '1,000,000,001' }],
    ['없는 날짜', { date: '2026-02-30' }], ['없는 분류', { category: '기타등등' }],
    ['잘못된 공개 범위', { scope: '모두' }], ['짧은 요청 ID', { requestId: 'a' }],
    ['너무 긴 가맹점', { merchant: '가'.repeat(101) }],
  ])('%s 입력을 거부하고 저장하지 않는다', (_name, patch) => {
    expect(add(login('owner'), patch).error.code).toBe('INVALID_INPUT');
    expect(store.transactions.all()).toHaveLength(0);
  });
});

describe('두 사람 사이의 공개 범위', () => {
  it('상대방에게 내 개인 거래를 보내지 않는다', () => {
    const owner = login('owner');
    add(owner, { merchant: '공동가게' });
    add(owner, { merchant: '비밀가게', scope: '개인' });
    const response = call({ action: 'listTransactions', token: login('partner'), month: '2026-12' });
    expect(response.data.transactions).toHaveLength(1);
    expect(JSON.stringify(response)).not.toContain('비밀가게');
  });

  it('상대방의 개인 지출은 가맹점과 메모 없이 월 합계만 저장한다', () => {
    const partner = login('partner');
    add(partner, { scope: '개인', merchant: '남기면안됨', memo: '메모도안됨', amount: 7_000 });
    add(partner, { scope: '개인', amount: 3_000 });
    expect(store.personalTotals.all()).toEqual([{ month: '2026-12', memberId: 'partner', total: 10_000 }]);
    expect(store.transactions.all()).toHaveLength(0);
    const everything = JSON.stringify(Object.values(store).map((table) => table.all()));
    expect(everything).not.toMatch(/남기면안됨|메모도안됨/);
  });

  it('상대방 개인 지출의 재전송은 합계에 두 번 더하지 않는다', () => {
    const partner = login('partner');
    const requestId = randomUUID();
    add(partner, { scope: '개인', requestId });
    add(partner, { scope: '개인', requestId });
    expect(store.personalTotals.all()[0]?.total).toBe(12_500);
  });
});

describe('단축어 토큰', () => {
  it('거래는 추가할 수 있지만 조회나 토큰 발급은 할 수 없다', () => {
    const device = call({ action: 'createDeviceToken', token: login('owner'), label: '내 아이폰' }).data.token;
    expect(add(device).ok).toBe(true);
    expect(store.transactions.all()[0]?.source).toBe('단축어');
    expect(call({ action: 'listTransactions', token: device, month: '2026-12' }).error.code).toBe('FORBIDDEN');
    expect(call({ action: 'createDeviceToken', token: device, label: '복제' }).error.code).toBe('FORBIDDEN');
  });

  it('폐기한 토큰은 거부하고 남의 토큰은 폐기할 수 없다', () => {
    const owner = login('owner');
    const device = call({ action: 'createDeviceToken', token: owner, label: '내 아이폰' }).data;
    expect(call({ action: 'revokeDeviceToken', token: login('partner'), id: device.id }).error.code).toBe('NOT_FOUND');
    expect(add(device.token).ok).toBe(true);
    expect(call({ action: 'revokeDeviceToken', token: owner, id: device.id }).ok).toBe(true);
    expect(add(device.token).error.code).toBe('UNAUTHORIZED');
  });
});

describe('잘못된 요청', () => {
  it.each(['', '{', 'null', '[]', '{"action":"constructor"}'])('%j을 오류로 응답한다', (body) => {
    expect(api(body)).toMatchObject({ ok: false, error: { code: 'INVALID_INPUT' } });
  });
  it('토큰 없이 조회하면 거부한다', () => {
    expect(call({ action: 'listTransactions', month: '2026-12' }).error.code).toBe('UNAUTHORIZED');
  });
});
