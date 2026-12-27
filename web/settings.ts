import type { Overview } from '../shared/overview.ts';
import { $, button, digits, element, fillCategories, formatMoney, row, setMoney } from './dom.ts';
import { won } from './pace-text.ts';

interface Actions {
  /** 저장한 뒤 요약을 다시 불러온다. 실패하면 화면에 알린다. */
  save(button: HTMLButtonElement, action: string, body: object, message: string, after?: () => unknown): void;
}

const field = (id: string) => $<HTMLInputElement>(id);

export function setupSettings({ save }: Actions) {
  let editing = '';
  /** 한 양식을 저장해도 다른 양식에 적던 내용은 지우지 않는다. */
  const unsaved = new Set<string>();
  for (const id of ['budget-form', 'plan-form', 'goal-form']) $(id).addEventListener('input', () => unsaved.add(id));

  function onSubmit(id: string, run: (submit: HTMLButtonElement) => void): void {
    $(id).addEventListener('submit', (event) => {
      event.preventDefault();
      run($(id).querySelector<HTMLButtonElement>('[type=submit]')!);
    });
  }

  function editAsset(asset: Overview['assets'][number] | null): void {
    editing = asset?.id ?? '';
    field('asset-name').value = asset?.name ?? '';
    $<HTMLSelectElement>('asset-purpose').value = asset?.purpose ?? '집';
    setMoney(field('asset-balance'), asset?.balance ?? null);
    $('asset-submit').textContent = asset ? '잔액 갱신' : '자산 추가';
    $('asset-cancel').hidden = !asset;
    $('asset-delete').hidden = !asset;
    if (asset) field('asset-balance').focus();
  }

  let editingRecurring = '';
  function editRecurring(item: Overview['recurring'][number] | null): void {
    editingRecurring = item?.id ?? '';
    field('recurring-name').value = item?.name ?? '';
    if (item) $<HTMLSelectElement>('recurring-category').value = item.category;
    setMoney(field('recurring-amount'), item?.amount ?? null);
    field('recurring-day').value = item ? String(item.day) : '';
    $('recurring-submit').textContent = item ? '고정지출 수정' : '고정지출 추가';
    $('recurring-cancel').hidden = !item;
    $('recurring-delete').hidden = !item;
    if (item) field('recurring-name').focus();
  }

  onSubmit('recurring-form', (submit) => save(submit, 'saveRecurring', {
    id: editingRecurring, name: field('recurring-name').value,
    category: $<HTMLSelectElement>('recurring-category').value,
    amount: digits(field('recurring-amount').value), day: Number(field('recurring-day').value),
  }, '고정지출을 저장했습니다.', () => editRecurring(null)));
  $('recurring-cancel').addEventListener('click', () => editRecurring(null));
  $('recurring-delete').addEventListener('click', () => {
    if (!confirm(`'${field('recurring-name').value}' 자동 등록을 멈춥니다. 이미 등록한 지출은 남습니다.`)) return;
    save($<HTMLButtonElement>('recurring-delete'), 'deleteRecurring', { id: editingRecurring },
      '고정지출을 지웠습니다.', () => editRecurring(null));
  });
  onSubmit('budget-form', (submit) => {
    const inputs = [...$('budget-fields').querySelectorAll('input')].filter((input) => input.value);
    const budgets = Object.fromEntries(inputs.map((input) => [input.name, digits(input.value)]));
    save(submit, 'saveBudgets', { budgets }, '월 예산을 저장했습니다.', () => unsaved.delete('budget-form'));
  });
  onSubmit('plan-form', (submit) => save(submit, 'savePlan',
    { saving: digits(field('saving').value), travel: digits(field('travel').value) }, '저축 계획을 저장했습니다.', () => unsaved.delete('plan-form')));
  onSubmit('goal-form', (submit) => save(submit, 'saveGoal',
    { target: digits(field('target').value), deadline: field('deadline').value }, '목표를 저장했습니다.', () => unsaved.delete('goal-form')));
  onSubmit('asset-form', (submit) => save(submit, 'saveAsset', {
    id: editing, name: field('asset-name').value,
    purpose: $<HTMLSelectElement>('asset-purpose').value, balance: digits(field('asset-balance').value),
  }, '자산을 저장했습니다.', () => editAsset(null)));
  $('asset-cancel').addEventListener('click', () => editAsset(null));
  $('asset-delete').addEventListener('click', () => {
    if (!confirm(`'${field('asset-name').value}' 자산과 지난달 기록을 모두 지웁니다. 되돌릴 수 없습니다.`)) return;
    save($<HTMLButtonElement>('asset-delete'), 'deleteAsset', { id: editing }, '자산을 지웠습니다.', () => editAsset(null));
  });

  const render = ({ role, recurring, budgets, plan, goal, assets }: Overview): void => {
    const isPartner = role === 'partner';
    $('partner-notice').hidden = !isPartner;
    $<HTMLOptionElement>('asset-private').disabled = isPartner;
    $('assets-help').textContent = isPartner ? '집 자금만 등록하세요. 두 사람이 함께 봅니다.'
      : '집 자금은 두 사람이 함께 보고, 그 밖의 자산은 나만 봅니다.';
    // 고르던 분류가 다시 그릴 때 바뀌지 않게, 보여줄 분류가 달라질 때만 채운다.
    const categories = $<HTMLSelectElement>('recurring-category');
    if (categories.dataset.role !== role) {
      fillCategories(categories, isPartner ? '공동' : undefined);
      categories.dataset.role = role;
    }
    $('recurring-help').textContent = `결제일부터 처음 앱을 열 때 지출로 등록합니다. 금액이 매달 다른 지출은 직접 입력하세요.${
      isPartner ? ' 개인 지출은 이름이 시트에 남으므로 등록할 수 없습니다.' : ''}`;
    $('recurring').replaceChildren(...recurring.map((item) => row(item.name,
      `${item.category} · ${won(item.amount)} · 다음 등록 ${Number(item.nextDate.slice(5, 7))}월 ${Number(item.nextDate.slice(8))}일`,
      button('수정', `${item.name} 고정지출 수정`, () => editRecurring(item)))));
    if (!unsaved.has('budget-form')) $('budget-fields').replaceChildren(...budgets.filter(({ kind }) => kind !== '적립').map(({ key, amount }) => {
      const input = element('input');
      input.name = key;
      input.inputMode = 'numeric';
      input.autocomplete = 'off';
      input.placeholder = '정하지 않음';
      input.required = amount !== null;
      setMoney(input, amount);
      input.addEventListener('input', () => formatMoney(input));
      return element('label', key, 'money-row', input);
    }));
    if (!unsaved.has('plan-form')) {
      setMoney(field('saving'), plan.saving);
      setMoney(field('travel'), plan.travel);
    }
    if (!unsaved.has('goal-form')) {
      setMoney(field('target'), goal?.target ?? null);
      field('deadline').value = goal?.deadline ?? '';
    }
    $('assets').replaceChildren(...assets.map((asset) => {
      const detail = `${asset.purpose === '집' ? '집 자금' : '나만 보는 자산'} · ${won(asset.balance)} · ${Number(asset.month.slice(5))}월 기준`;
      return row(asset.name, detail, asset.mine
        ? button('갱신', `${asset.name} 잔액 갱신`, () => editAsset(asset)) : element('span', '상대방', 'muted'));
    }));
  };
  /** 로그아웃할 때 적던 내용이 다음 사람에게 보이지 않게 한다. */
  const reset = () => { unsaved.clear(); editAsset(null); editRecurring(null); };
  return { render, reset };
}
