import './style.css';
import { koreanDate } from '../shared/date.ts';
import { CATEGORY_GROUPS, defaultScope, type Scope, type Transaction } from '../shared/transaction.ts';
import { request, RequestError } from './api.ts';
import { showGoogleButton } from './google-login.ts';

const SESSION_KEY = 'home-ledger-session';
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const amount = $<HTMLInputElement>('amount');
const category = $<HTMLSelectElement>('category');
const date = $<HTMLInputElement>('date');
const merchant = $<HTMLInputElement>('merchant');
const entry = $<HTMLFormElement>('entry');
const device = $<HTMLFormElement>('device');
const won = new Intl.NumberFormat('ko-KR');

let token = localStorage.getItem(SESSION_KEY) ?? '';
let role: 'owner' | 'partner' = 'owner';
/** 응답을 못 받은 저장을 같은 ID로 다시 보내 중복을 막는다. */
let pending: { body: string; requestId: string } | null = null;

function notify(message: string, isError = false): void {
  const notice = $('notice');
  notice.textContent = message;
  notice.classList.toggle('error', isError);
  notice.hidden = !message;
}

function fail(error: unknown): void {
  if (error instanceof RequestError && error.code === 'UNAUTHORIZED') void showLogin();
  notify(error instanceof Error ? error.message : '요청을 처리하지 못했습니다. 다시 시도해 주세요', true);
}

const authed = <T>(action: string, body: object = {}) => request<T>(action, { token, ...body });

async function whileDisabled(button: HTMLButtonElement, work: () => Promise<void>): Promise<void> {
  button.disabled = true;
  try { await work(); } catch (error) { fail(error); } finally { button.disabled = false; }
}

function setScope(scope: Scope): void {
  const radio = entry.querySelector<HTMLInputElement>(`input[name=scope][value="${scope}"]`);
  if (radio) radio.checked = true;
  describeScope();
}

function selectedScope(): Scope {
  return new FormData(entry).get('scope') as Scope;
}

function describeScope(): void {
  const personal = selectedScope() === '개인';
  const hidesDetail = personal && role === 'partner';
  $('scope-help').textContent = hidesDetail ? '사용처는 저장하지 않고 월 합계에만 더합니다.'
    : personal ? '나만 볼 수 있습니다.' : '두 사람이 함께 봅니다.';
  merchant.disabled = hidesDetail;
  if (hidesDetail) merchant.value = '';
}

function row(title: string, detail: string, end: Node): HTMLLIElement {
  const item = document.createElement('li');
  const body = document.createElement('div');
  const sub = document.createElement('div');
  body.textContent = title;
  sub.textContent = detail;
  sub.className = 'muted';
  body.append(sub);
  item.append(body, end);
  return item;
}

async function loadHistory(): Promise<void> {
  const state = $('history-state');
  state.textContent = '내역을 불러오는 중입니다.';
  $('retry').hidden = true;
  try {
    const data = await authed<{ transactions: Transaction[]; personalTotal: number }>(
      'listTransactions', { month: koreanDate(new Date()).slice(0, 7) });
    $('history').replaceChildren(...data.transactions.map((item) => {
      const price = document.createElement('strong');
      price.textContent = `${won.format(item.amount)}원`;
      const day = `${Number(item.date.slice(5, 7))}월 ${Number(item.date.slice(8))}일`;
      return row(item.merchant || item.category, `${day} · ${item.category} · ${item.scope}`, price);
    }));
    if (data.personalTotal) state.textContent = `내 개인 지출 합계 ${won.format(data.personalTotal)}원`;
    else state.textContent = data.transactions.length ? '' : '이번 달 지출이 없습니다. 위에서 첫 지출을 입력하세요.';
  } catch (error) {
    state.textContent = '내역을 불러오지 못했습니다.';
    $('retry').hidden = false;
    throw error;
  }
}

async function loadDevices(): Promise<void> {
  const devices = await authed<{ id: string; label: string; createdAt: string }[]>('listDeviceTokens');
  $('devices').replaceChildren(...devices.map(({ id, label, createdAt }) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = '연결 해제';
    button.setAttribute('aria-label', `${label} 연결 해제`);
    button.addEventListener('click', () => whileDisabled(button, async () => {
      await authed('revokeDeviceToken', { id });
      await loadDevices();
      notify(`${label} 연결을 해제했습니다.`);
    }));
    return row(label, `${koreanDate(new Date(createdAt))} 연결`, button);
  }));
}

async function showLogin(): Promise<void> {
  token = '';
  localStorage.removeItem(SESSION_KEY);
  $('ledger').hidden = true;
  $('logout').hidden = true;
  $('login').hidden = false;
  $('device-result').hidden = true;
  $<HTMLInputElement>('device-token').value = '';
  try {
    await showGoogleButton($('google-button'), async (idToken) => {
      try {
        notify('로그인하는 중입니다.');
        token = (await request<{ token: string }>('login', { idToken })).token;
        localStorage.setItem(SESSION_KEY, token);
        await showLedger();
        notify('');
      } catch (error) { fail(error); }
    });
  } catch (error) { fail(error); }
}

async function showLedger(): Promise<void> {
  role = (await authed<{ role: typeof role }>('me')).role;
  $('login').hidden = true;
  $('ledger').hidden = false;
  $('logout').hidden = false;
  date.value = koreanDate(new Date());
  setScope(defaultScope(category.value) ?? '공동');
  await loadHistory();
  await loadDevices();
}

category.append(...CATEGORY_GROUPS.map(({ name, categories }) => {
  const group = document.createElement('optgroup');
  group.label = name;
  group.append(...categories.map((item) => new Option(item, item)));
  return group;
}));
category.addEventListener('change', () => setScope(defaultScope(category.value) ?? '공동'));
entry.addEventListener('change', describeScope);
amount.addEventListener('input', () => {
  const digits = amount.value.replace(/\D/g, '');
  amount.value = digits ? won.format(Number(digits)) : '';
});

entry.addEventListener('submit', (event) => {
  event.preventDefault();
  void whileDisabled(entry.querySelector<HTMLButtonElement>('[type=submit]')!, async () => {
    const values = {
      amount: Number(amount.value.replace(/\D/g, '')), category: category.value,
      date: date.value, scope: selectedScope(), merchant: merchant.value,
    };
    const body = JSON.stringify(values);
    if (pending?.body !== body) pending = { body, requestId: crypto.randomUUID() };
    await authed('addTransaction', { ...values, requestId: pending.requestId });
    pending = null;
    amount.value = '';
    merchant.value = '';
    notify(`${won.format(values.amount)}원을 저장했습니다.`);
    await loadHistory();
  });
});

device.addEventListener('submit', (event) => {
  event.preventDefault();
  void whileDisabled(device.querySelector('button')!, async () => {
    const label = $<HTMLInputElement>('device-label');
    const created = await authed<{ token: string }>('createDeviceToken', { label: label.value });
    label.value = '';
    $<HTMLInputElement>('device-token').value = created.token;
    $('device-result').hidden = false;
    notify('토큰을 만들었습니다. 단축어에 붙여 넣으세요.');
    await loadDevices();
  });
});

$('copy-token').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText($<HTMLInputElement>('device-token').value);
    notify('토큰을 복사했습니다.');
  } catch { notify('복사하지 못했습니다. 토큰을 길게 눌러 복사해 주세요.', true); }
});
$('retry').addEventListener('click', () => void loadHistory().catch(fail));
$('logout').addEventListener('click', () => whileDisabled($<HTMLButtonElement>('logout'), async () => {
  await authed('logout');
  await showLogin();
}));

if (token) {
  showLedger().catch((error) => {
    // 연결 오류일 때는 세션을 지우지 않아 새로고침으로 이어서 쓸 수 있다.
    fail(error);
  });
} else void showLogin();
