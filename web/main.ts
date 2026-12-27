import './style.css';
import { koreanDate } from '../shared/date.ts';
import type { Overview } from '../shared/overview.ts';
import { CATEGORY_GROUPS, defaultScope, type Scope, type Transaction } from '../shared/transaction.ts';
import { request, RequestError } from './api.ts';
import { $, button, digits, element, formatMoney, row, setMoney } from './dom.ts';
import { showGoogleButton } from './google-login.ts';
import { renderHome } from './home.ts';
import { won } from './pace-text.ts';
import { setupSettings } from './settings.ts';

const SESSION_KEY = 'home-ledger-session';
const amount = $<HTMLInputElement>('amount');
const category = $<HTMLSelectElement>('category');
const date = $<HTMLInputElement>('date');
const merchant = $<HTMLInputElement>('merchant');
const entry = $<HTMLFormElement>('entry');
const device = $<HTMLFormElement>('device');
const month = $<HTMLInputElement>('month');

let token = localStorage.getItem(SESSION_KEY) ?? '';
let role: 'owner' | 'partner' = 'owner';
/** 응답을 못 받은 저장을 같은 ID로 다시 보내 중복을 막는다. */
let pending: { body: string; requestId: string } | null = null;
let editing: Transaction | null = null;
let memberId = '';
/** 늦게 도착한 이전 달의 응답이 지금 고른 달을 덮어쓰지 않게 한다. */
let historyRequest = 0;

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

async function whileDisabled(target: HTMLButtonElement, work: () => Promise<void>): Promise<void> {
  target.disabled = true;
  try { await work(); } catch (error) { fail(error); } finally { target.disabled = false; }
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

type View = 'home' | 'entry' | 'history' | 'settings';

function show(view: View): void {
  for (const node of document.querySelectorAll<HTMLElement>('[data-view]')) node.hidden = node.id !== `view-${view}`;
  for (const node of document.querySelectorAll<HTMLElement>('[data-go]')) {
    if (node.dataset.go === view) node.setAttribute('aria-current', 'page');
    else node.removeAttribute('aria-current');
  }
  scrollTo(0, 0);
}

const settings = setupSettings({
  save: (submit, action, body, message, after) => void whileDisabled(submit, async () => {
    await authed(action, body);
    after?.();
    notify(message);
    await loadOverview();
  }),
});

async function loadOverview(): Promise<void> {
  const state = $('home-state');
  $('retry').hidden = true;
  try {
    const data = await authed<Overview>('overview');
    ({ role, memberId } = data);
    renderHome(data);
    settings.render(data);
    describeScope();
    state.hidden = true;
    $('home-content').hidden = false;
    if (!month.value) month.value = data.today.slice(0, 7);
    if (month.value === data.today.slice(0, 7)) {
      historyRequest += 1;
      renderHistory(data.transactions, data.personalTotal);
    }
  } catch (error) {
    state.textContent = '가계부를 불러오지 못했습니다.';
    state.hidden = false;
    $('home-content').hidden = true;
    $('retry').hidden = false;
    throw error;
  }
}

function renderHistory(transactions: Transaction[], personalTotal: number): void {
  $('history').replaceChildren(...transactions.map((item) => {
    const day = `${Number(item.date.slice(5, 7))}월 ${Number(item.date.slice(8))}일`;
    const price = element('strong', won(item.amount));
    const end = item.memberId === memberId
      ? element('div', '', 'row-end', price, button('수정', `${item.merchant || item.category} ${won(item.amount)} 수정`, () => startEdit(item)))
      : element('div', '', 'row-end', price, element('span', '상대방', 'muted'));
    return row(item.merchant || item.category, `${day} · ${item.category} · ${item.scope}`, end);
  }));
  $('personal-form').hidden = role !== 'partner';
  setMoney($<HTMLInputElement>('personal-total'), personalTotal);
  $('history-state').textContent = transactions.length ? '' : '이 달에 보이는 지출이 없습니다.';
}

async function loadHistory(): Promise<void> {
  const state = $('history-state');
  const current = ++historyRequest;
  $('history').replaceChildren();
  $('personal-form').hidden = true;
  state.textContent = '내역을 불러오는 중입니다.';
  try {
    const data = await authed<{ transactions: Transaction[]; personalTotal: number }>('listTransactions', { month: month.value });
    if (current === historyRequest) renderHistory(data.transactions, data.personalTotal);
  } catch (error) {
    if (current === historyRequest) state.textContent = '내역을 불러오지 못했습니다. 달을 다시 선택해 주세요.';
    throw error;
  }
}

/** 이번 달 내역은 요약에 들어 있어, 다른 달을 보고 있을 때만 따로 불러온다. */
async function refresh(): Promise<void> {
  await Promise.all([loadOverview(), month.value === koreanDate(new Date()).slice(0, 7) ? null : loadHistory()]);
}

function resetEntry(): void {
  editing = null;
  amount.value = '';
  merchant.value = '';
  date.value = koreanDate(new Date());
  if (category.selectedIndex < 0) category.selectedIndex = 0;
  setScope(defaultScope(category.value) ?? '공동');
  $('entry-title').textContent = '지출 입력';
  $('entry-submit').textContent = '지출 저장';
  $('edit-actions').hidden = true;
}

function startEdit(item: Transaction): void {
  editing = item;
  setMoney(amount, item.amount);
  // 세분화하기 전 분류는 목록에 없으므로 빈 채로 두고 새 분류를 고르게 한다.
  category.value = item.category;
  date.value = item.date;
  merchant.value = item.merchant;
  setScope(item.scope);
  $('entry-title').textContent = '지출 수정';
  $('entry-submit').textContent = '수정한 내용 저장';
  $('edit-actions').hidden = false;
  notify(category.value ? '' : `'${item.category}' 분류가 나뉘었습니다. 새 분류를 골라 주세요.`);
  show('entry');
}

async function loadDevices(): Promise<void> {
  const devices = await authed<{ id: string; label: string; createdAt: string }[]>('listDeviceTokens');
  $('devices').replaceChildren(...devices.map(({ id, label, createdAt }) => {
    const revoke = button('연결 해제', `${label} 연결 해제`, (self) => void whileDisabled(self, async () => {
      await authed('revokeDeviceToken', { id });
      await loadDevices();
      notify(`${label} 연결을 해제했습니다.`);
    }));
    return row(label, `${koreanDate(new Date(createdAt))} 연결`, revoke);
  }));
}

async function showLogin(): Promise<void> {
  token = '';
  localStorage.removeItem(SESSION_KEY);
  $('ledger').hidden = true;
  $('nav').hidden = true;
  // 다른 계정으로 로그인했을 때 이전 사람의 내용이 남지 않게 한다.
  $('home-content').hidden = true;
  $('history').replaceChildren();
  $('assets').replaceChildren();
  $('devices').replaceChildren();
  month.value = '';
  settings.reset();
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
  $('login').hidden = true;
  $('ledger').hidden = false;
  $('logout').hidden = false;
  $('nav').hidden = false;
  $('home-state').textContent = '불러오는 중입니다.';
  $('home-state').hidden = false;
  resetEntry();
  show('home');
  await loadOverview();
}

category.append(...CATEGORY_GROUPS.map(({ name, categories }) => {
  const group = document.createElement('optgroup');
  group.label = name;
  group.append(...categories.map((item) => new Option(item, item)));
  return group;
}));
category.addEventListener('change', () => setScope(defaultScope(category.value) ?? '공동'));
entry.addEventListener('change', describeScope);
for (const input of document.querySelectorAll<HTMLInputElement>('#amount, [data-money]')) {
  input.addEventListener('input', () => formatMoney(input));
}
for (const node of document.querySelectorAll<HTMLElement>('[data-go]')) {
  node.addEventListener('click', () => {
    const view = node.dataset.go as View;
    if (editing) resetEntry();
    notify('');
    show(view);
    if (view === 'settings') void loadDevices().catch(fail);
  });
}
month.addEventListener('change', () => { if (month.value) void loadHistory().catch(fail); });

entry.addEventListener('submit', (event) => {
  event.preventDefault();
  void whileDisabled($<HTMLButtonElement>('entry-submit'), async () => {
    const values = {
      amount: digits(amount.value), category: category.value,
      date: date.value, scope: selectedScope(), merchant: merchant.value,
    };
    if (editing) {
      await authed('updateTransaction', { ...values, id: editing.id, memo: editing.memo });
      resetEntry();
      show('history');
      notify('지출을 수정했습니다.');
    } else {
      const body = JSON.stringify(values);
      if (pending?.body !== body) pending = { body, requestId: crypto.randomUUID() };
      await authed('addTransaction', { ...values, requestId: pending.requestId });
      pending = null;
      resetEntry();
      show('home');
      notify(`${won(values.amount)}을 저장했습니다.`);
    }
    await refresh();
  });
});

$('edit-cancel').addEventListener('click', () => { resetEntry(); notify(''); show('history'); });
$('edit-delete').addEventListener('click', () => {
  const target = editing;
  if (!target || !confirm(`${won(target.amount)} 지출을 지웁니다. 되돌릴 수 없습니다.`)) return;
  void whileDisabled($<HTMLButtonElement>('edit-delete'), async () => {
    await authed('deleteTransaction', { id: target.id });
    resetEntry();
    show('history');
    notify('지출을 지웠습니다.');
    await refresh();
  });
});

$('personal-form').addEventListener('submit', (event) => {
  event.preventDefault();
  void whileDisabled($('personal-form').querySelector('button')!, async () => {
    await authed('setPersonalTotal', { month: month.value, total: digits($<HTMLInputElement>('personal-total').value) });
    notify('개인 지출 합계를 고쳤습니다.');
    await refresh();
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
$('retry').addEventListener('click', () => void loadOverview().catch(fail));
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
