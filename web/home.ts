import { addMonths } from '../shared/date.ts';
import type { Overview } from '../shared/overview.ts';
import { $, element } from './dom.ts';
import { describePace, won } from './pace-text.ts';

const monthName = (month: string) => `${Number(month.slice(0, 4))}년 ${Number(month.slice(5, 7))}월`;

function bar(value: number, max: number, label: string): HTMLProgressElement {
  const node = element('progress');
  node.max = Math.max(1, max);
  node.value = Math.min(value, node.max);
  node.setAttribute('aria-label', label);
  return node;
}

function facts(items: [string, string][]): HTMLElement {
  return element('dl', '', '', ...items.map(([term, value]) =>
    element('div', '', '', element('dt', term), element('dd', value))));
}

function renderPace({ pace }: Overview): void {
  if (!pace) {
    $('pace').replaceChildren(element('p', '식비·생활이나 용돈 예산을 정하면 더 쓸 수 있는 돈을 계산합니다. 설정에서 월 예산을 입력하세요.', 'muted'));
    return;
  }
  const text = describePace(pace);
  $('pace').replaceChildren(
    element('p', text.label, 'pace-label'),
    element('p', won(text.amount), text.over ? 'figure over' : 'figure'),
    element('p', text.daily, 'pace-daily'),
    element('p', text.advice, 'muted'),
  );
}

function renderBudgets({ budgets }: Overview): void {
  const shown = budgets.filter((item) => item.amount !== null || item.spent > 0);
  $('budgets').replaceChildren(...shown.map(({ key, amount, spent }) => {
    const over = amount !== null && spent > amount;
    const left = amount === null ? `${won(spent)} 씀` : over ? `${won(spent - amount)} 초과` : `${won(amount - spent)} 남음`;
    const line = element('div', '', 'line', element('span', key), element('strong', left, over ? 'over' : ''));
    const item = element('li', '', 'stack', line);
    if (amount !== null) item.append(bar(spent, amount, `${key} 예산 사용`), element('div', `${won(amount)} 중 ${won(spent)} 씀`, 'muted'));
    return item;
  }));
  $('budgets-empty').hidden = shown.length > 0;
}

function renderGoal({ goal, homeFund, today }: Overview): void {
  if (!goal) {
    $('goal').replaceChildren(facts([['지금까지 모은 집 자금', won(homeFund)]]),
      element('p', '설정에서 목표 금액과 기한을 입력하면 달성 시점을 계산합니다.', 'muted'));
    return;
  }
  const reach = goal.monthsToTarget === null ? '월 저축을 입력하면 계산합니다'
    : goal.monthsToTarget === 0 ? '달성했습니다' : monthName(addMonths(today.slice(0, 7), goal.monthsToTarget));
  const items: [string, string][] = [
    ['지금까지 모은 집 자금', won(homeFund)], ['목표', won(goal.target)],
    ['매달 집 자금에 넣는 돈', won(goal.monthly)],
    [`${monthName(goal.deadline)} 예상`, won(goal.projected)], ['예상 달성 시점', reach],
  ];
  if (goal.shortfall > 0) items.push(['기한까지 부족한 돈', won(goal.shortfall)]);
  if (goal.monthlyGap) items.push(['기한에 맞추려면 매달 더', won(goal.monthlyGap)]);
  $('goal').replaceChildren(bar(homeFund, goal.target, '집 자금 달성률'), facts(items),
    element('p', '투자 수익률은 넣지 않은 계산입니다.', 'muted'));
}

export function renderHome(data: Overview): void {
  renderPace(data);
  renderBudgets(data);
  renderGoal(data);
}
