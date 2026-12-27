import { isValidDate, isValidMonth, koreanDate } from '../shared/date.ts';
import { defaultScope, type Scope, type Transaction } from '../shared/transaction.ts';
import { claimsAreValid, findMember, type GoogleClaims } from './auth.ts';
import { ApiError, spentAmount, text, wonOrZero, type Request } from './input.ts';
import { createPlanning } from './planning.ts';
import type { Member, Store, Token } from './store.ts';
import { canSeeTransaction } from './visibility.ts';

const SESSION_MS = 30 * 24 * 60 * 60 * 1000;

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

interface Caller { member: Member; token: Token }

export function createApi(deps: ApiDeps): Api {
  const { store } = deps;
  const planning = createPlanning(store, deps.now, () => deps.hash(deps.randomToken()).slice(0, 12));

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

  function transactionInput(request: Request) {
    const amount = spentAmount(request.amount);
    const date = text(request, 'date', 10) || koreanDate(deps.now());
    if (!isValidDate(date)) throw new ApiError('INVALID_INPUT', '날짜를 확인해 주세요');
    const category = text(request, 'category', 30, 1);
    const fallback = defaultScope(category);
    if (!fallback) throw new ApiError('INVALID_INPUT', '분류를 확인해 주세요');
    const scope = (text(request, 'scope', 2) || fallback) as Scope;
    if (scope !== '공동' && scope !== '개인') throw new ApiError('INVALID_INPUT', '공동 또는 개인을 선택해 주세요');
    return { date, amount, category, scope, merchant: text(request, 'merchant', 100), memo: text(request, 'memo', 300) };
  }

  const keepsTotalOnly = (member: Member, scope: Scope) => member.role === 'partner' && scope === '개인';

  function addTransaction(request: Request) {
    const { member, token } = authenticate(request);
    const id = text(request, 'requestId', 100, 8);
    const input = transactionInput(request);
    if (store.requests.all().some((row) => row.id === id)) return { duplicate: true };

    if (keepsTotalOnly(member, input.scope)) addPersonalTotal(member.id, input.date.slice(0, 7), input.amount);
    else store.transactions.append({ id, ...input, memberId: member.id, source: token.kind === 'device' ? '단축어' : '웹' });
    store.requests.append({ id });
    return { duplicate: false };
  }

  function updateTransaction(member: Member, request: Request) {
    const id = text(request, 'id', 100, 1);
    const input = transactionInput(request);
    const isMine = (row: Transaction) => row.id === id && row.memberId === member.id;
    const changed = keepsTotalOnly(member, input.scope)
      ? store.transactions.remove(isMine) > 0 : store.transactions.update(isMine, input);
    if (!changed) throw new ApiError('NOT_FOUND', '내가 쓴 지출만 고칠 수 있습니다');
    if (keepsTotalOnly(member, input.scope)) addPersonalTotal(member.id, input.date.slice(0, 7), input.amount);
    return {};
  }

  function deleteTransaction(member: Member, request: Request) {
    const id = text(request, 'id', 100, 1);
    const removed = store.transactions.remove((row) => row.id === id && row.memberId === member.id);
    if (!removed) throw new ApiError('NOT_FOUND', '내가 쓴 지출만 지울 수 있습니다');
    return {};
  }

  function setPersonalTotal(member: Member, request: Request) {
    if (member.role !== 'partner') throw new ApiError('FORBIDDEN', '개인 지출은 내역에서 고쳐 주세요');
    const month = text(request, 'month', 7);
    if (!isValidMonth(month)) throw new ApiError('INVALID_INPUT', '달을 확인해 주세요');
    const total = wonOrZero(request.total, '개인 합계');
    store.personalTotals.remove((row) => row.month === month && row.memberId === member.id);
    store.personalTotals.append({ month, memberId: member.id, total });
    return {};
  }

  function listTransactions(request: Request) {
    const { member } = session(request);
    const month = text(request, 'month', 7);
    if (!isValidMonth(month)) throw new ApiError('INVALID_INPUT', '조회할 달을 확인해 주세요');
    const transactions = store.transactions.all()
      .filter((row) => row.date.startsWith(`${month}-`) && canSeeTransaction(member, row))
      .sort((a, b) => b.date.localeCompare(a.date));
    const personalTotal = store.personalTotals.all()
      .find((row) => row.month === month && row.memberId === member.id)?.total ?? 0;
    return { transactions, personalTotal };
  }

  /** 로그인한 본인에게만 허용하는 요청. 단축어 토큰은 받지 않는다. */
  const signedIn = (action: (member: Member, request: Request) => unknown) =>
    (request: Request) => action(session(request).member, request);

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
    ['updateTransaction', signedIn(updateTransaction)],
    ['deleteTransaction', signedIn(deleteTransaction)],
    ['setPersonalTotal', signedIn(setPersonalTotal)],
    ['overview', signedIn(planning.overview)],
    ['saveBudgets', signedIn(planning.saveBudgets)],
    ['saveAsset', signedIn(planning.saveAsset)],
    ['deleteAsset', signedIn(planning.deleteAsset)],
    ['saveGoal', signedIn(planning.saveGoal)],
    ['savePlan', signedIn(planning.savePlan)],
    ['saveRecurring', signedIn(planning.saveRecurring)],
    ['deleteRecurring', signedIn(planning.deleteRecurring)],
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
