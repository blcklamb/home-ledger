import { isValidDate, isValidMonth, koreanDate } from '../shared/date.ts';
import { defaultScope, type Scope, type Transaction } from '../shared/transaction.ts';
import { claimsAreValid, findMember, type GoogleClaims } from './auth.ts';
import type { Member, Store, Token } from './store.ts';

const SESSION_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_AMOUNT = 1_000_000_000;

type ErrorCode = 'INVALID_INPUT' | 'LOGIN_DENIED' | 'UNAUTHORIZED' | 'FORBIDDEN' | 'NOT_FOUND';
export type ApiResult = { ok: true; data: unknown } | { ok: false; error: { code: string; message: string } };
export type Api = (body: string) => ApiResult;

export interface ApiDeps {
  store: Store;
  clientId: string;
  now: () => Date;
  randomToken: () => string;
  hash: (value: string) => string;
  /** 구글이 서명을 확인한 토큰의 내용. 유효하지 않으면 null */
  fetchClaims: (idToken: string) => GoogleClaims | null;
}

class ApiError extends Error {
  code: ErrorCode;
  constructor(code: ErrorCode, message: string) { super(message); this.code = code; }
}

type Request = Record<string, unknown>;
interface Caller { member: Member; token: Token }

function text(request: Request, key: string, max: number, min = 0): string {
  const value = request[key] ?? '';
  if (typeof value !== 'string') throw new ApiError('INVALID_INPUT', `${key} 값은 문자여야 합니다`);
  const trimmed = value.trim();
  if (trimmed.length < min || trimmed.length > max) throw new ApiError('INVALID_INPUT', `${key} 길이를 확인해 주세요`);
  return trimmed;
}

/** 단축어는 입력한 숫자를 문자로 보낼 수 있어 '12,500원' 같은 표기도 받는다. */
function parseAmount(value: unknown): number {
  const raw = typeof value === 'string' ? value.trim() : value;
  if (raw === undefined || raw === null || raw === '') {
    throw new ApiError('INVALID_INPUT', '금액이 비어 있습니다. 단축어라면 amount 값에 입력 결과를 연결해 주세요');
  }
  const amount = typeof raw === 'string' && /^(\d+|\d{1,3}(,\d{3})+)원?$/.test(raw)
    ? Number(raw.replace(/[,원]/g, '')) : raw;
  if (typeof amount !== 'number' || !Number.isInteger(amount) || amount <= 0 || amount > MAX_AMOUNT) {
    throw new ApiError('INVALID_INPUT', '금액은 1원 이상의 정수로 입력해 주세요');
  }
  return amount;
}

export function createApi(deps: ApiDeps): Api {
  const { store } = deps;

  function issueToken(memberId: string, kind: Token['kind'], label: string, expiresAt: string) {
    const token = deps.randomToken();
    const hash = deps.hash(token);
    const id = hash.slice(0, 12);
    store.tokens.append({
      id, hash, memberId, kind, label, createdAt: deps.now().toISOString(), expiresAt, revokedAt: '',
    });
    return { id, token };
  }

  function authenticate(request: Request): Caller {
    const denied = () => new ApiError('UNAUTHORIZED', '로그인이 만료되었습니다. 다시 로그인해 주세요');
    if (typeof request.token !== 'string' || !request.token) throw denied();
    const hash = deps.hash(request.token);
    const token = store.tokens.all().find((row) => row.hash === hash);
    if (!token || token.revokedAt) throw denied();
    if (token.kind === 'session' && !(Date.parse(token.expiresAt) > deps.now().getTime())) throw denied();
    const member = store.members.all().find((row) => row.id === token.memberId);
    if (!member) throw denied();
    return { member, token };
  }

  function session(request: Request): Caller {
    const caller = authenticate(request);
    if (caller.token.kind !== 'session') throw new ApiError('FORBIDDEN', '단축어로는 거래만 추가할 수 있습니다');
    return caller;
  }

  function login(request: Request) {
    const claims = deps.fetchClaims(text(request, 'idToken', 10_000, 1));
    const member = claims && claimsAreValid(claims, deps.clientId, deps.now())
      ? findMember(store.members.all(), claims) : null;
    if (!claims || !member) throw new ApiError('LOGIN_DENIED', '이 가계부에 등록된 구글 계정이 아닙니다');
    if (!member.sub) store.members.update((row) => row.id === member.id, { sub: claims.sub });
    const expiresAt = new Date(deps.now().getTime() + SESSION_MS).toISOString();
    return { token: issueToken(member.id, 'session', '웹', expiresAt).token, expiresAt };
  }

  function addPersonalTotal(memberId: string, month: string, amount: number): void {
    const isTarget = (row: { month: string; memberId: string }) => row.month === month && row.memberId === memberId;
    const current = store.personalTotals.all().find(isTarget);
    if (current) store.personalTotals.update(isTarget, { total: current.total + amount });
    else store.personalTotals.append({ month, memberId, total: amount });
  }

  function addTransaction(request: Request) {
    const { member, token } = authenticate(request);
    const id = text(request, 'requestId', 100, 8);
    const amount = parseAmount(request.amount);
    const date = text(request, 'date', 10) || koreanDate(deps.now());
    if (!isValidDate(date)) throw new ApiError('INVALID_INPUT', '날짜를 확인해 주세요');
    const category = text(request, 'category', 30, 1);
    const fallback = defaultScope(category);
    if (!fallback) throw new ApiError('INVALID_INPUT', '분류를 확인해 주세요');
    const scope = (text(request, 'scope', 2) || fallback) as Scope;
    if (scope !== '공동' && scope !== '개인') throw new ApiError('INVALID_INPUT', '공동 또는 개인을 선택해 주세요');
    const merchant = text(request, 'merchant', 100);
    const memo = text(request, 'memo', 300);

    if (store.requests.all().some((row) => row.id === id)) return { duplicate: true };

    if (member.role === 'partner' && scope === '개인') {
      addPersonalTotal(member.id, date.slice(0, 7), amount);
    } else {
      const transaction: Transaction = {
        id, date, amount, category, scope, memberId: member.id, merchant, memo,
        source: token.kind === 'device' ? '단축어' : '웹',
      };
      store.transactions.append(transaction);
    }
    store.requests.append({ id });
    return { duplicate: false };
  }

  function listTransactions(request: Request) {
    const { member } = session(request);
    const month = text(request, 'month', 7);
    if (!isValidMonth(month)) throw new ApiError('INVALID_INPUT', '조회할 달을 확인해 주세요');
    const transactions = store.transactions.all()
      .filter((row) => row.date.startsWith(`${month}-`) && (row.scope === '공동' || row.memberId === member.id))
      .sort((a, b) => b.date.localeCompare(a.date));
    const personalTotal = store.personalTotals.all()
      .find((row) => row.month === month && row.memberId === member.id)?.total ?? 0;
    return { transactions, personalTotal };
  }

  const actions = new Map<string, (request: Request) => unknown>([
    ['login', login],
    ['me', (request) => {
      const { member } = session(request);
      return { id: member.id, role: member.role };
    }],
    ['logout', (request) => {
      const { token } = session(request);
      store.tokens.update((row) => row.id === token.id, { revokedAt: deps.now().toISOString() });
      return {};
    }],
    ['addTransaction', addTransaction],
    ['listTransactions', listTransactions],
    ['createDeviceToken', (request) => {
      const { member } = session(request);
      return issueToken(member.id, 'device', text(request, 'label', 40, 1), '');
    }],
    ['listDeviceTokens', (request) => {
      const { member } = session(request);
      return store.tokens.all()
        .filter((row) => row.memberId === member.id && row.kind === 'device' && !row.revokedAt)
        .map(({ id, label, createdAt }) => ({ id, label, createdAt }));
    }],
    ['revokeDeviceToken', (request) => {
      const { member } = session(request);
      const id = text(request, 'id', 12, 12);
      const revoked = store.tokens.update(
        (row) => row.id === id && row.memberId === member.id && row.kind === 'device' && !row.revokedAt,
        { revokedAt: deps.now().toISOString() },
      );
      if (!revoked) throw new ApiError('NOT_FOUND', '연결된 단축어를 찾을 수 없습니다');
      return {};
    }],
  ]);

  return (body) => {
    try {
      let request: unknown;
      try { request = JSON.parse(body); } catch { throw new ApiError('INVALID_INPUT', '요청 형식을 확인해 주세요'); }
      const name = request && typeof request === 'object' ? (request as Request).action : undefined;
      const action = typeof name === 'string' ? actions.get(name) : undefined;
      if (!action) throw new ApiError('INVALID_INPUT', '지원하지 않는 요청입니다');
      return { ok: true, data: action(request as Request) };
    } catch (error) {
      if (error instanceof ApiError) return { ok: false, error: { code: error.code, message: error.message } };
      throw error;
    }
  };
}
