import { daysInMonth } from './date.ts';

/** 변동: 하루에 쓸 돈을 계산한다. 고정: 쓴 금액만 본다. 적립: 모아둔 돈에서 쓰므로 월 예산과 섞지 않는다. */
export type BudgetKind = '변동' | '고정' | '적립';

export const BUDGETS = [
  { key: '식비·생활', kind: '변동', categories: ['장보기', '외식·배달', '카페·간식', '생활용품', '데이트'] },
  { key: '용돈', kind: '변동', categories: ['쇼핑·미용', '의료·건강', '자기계발·취미', '경조사·선물', '용돈'] },
  { key: '월세·이자', kind: '고정', categories: ['월세·이자'] },
  { key: '공과금', kind: '고정', categories: ['공과금'] },
  { key: '통신·교통', kind: '고정', categories: ['통신', '교통'] },
  { key: 'OTT·구독', kind: '고정', categories: ['OTT·구독'] },
  { key: '보장보험료', kind: '고정', categories: ['보장보험료'] },
  { key: '여행', kind: '적립', categories: ['여행'] },
] as const satisfies readonly { key: string; kind: BudgetKind; categories: readonly string[] }[];

export type BudgetKey = (typeof BUDGETS)[number]['key'];

/** 분류를 세분화하기 전에 저장한 내역이 속하는 예산 */
const FORMER: Record<string, BudgetKey> = { '생활·식비': '식비·생활', '데이트·여행': '식비·생활', '통신·교통': '통신·교통' };

export function budgetOf(category: string): (typeof BUDGETS)[number] | null {
  return BUDGETS.find((budget) => (budget.categories as readonly string[]).includes(category) || budget.key === FORMER[category]) ?? null;
}

export interface SpendingPace {
  budget: number;
  spent: number;
  /** 음수면 예산을 넘긴 금액 */
  remaining: number;
  /** 오늘을 뺀 이번 달의 남은 날 */
  daysLeft: number;
  averagePerDay: number;
  /** 남은 날에 하루 쓸 수 있는 금액. 말일이면 null */
  allowedPerDay: number | null;
  /** 지금까지의 하루 평균보다 줄여야 하는 금액. 말일이면 null */
  cutPerDay: number | null;
}

export function spendingPace(input: { budget: number; spent: number; spentToDate: number; today: string }): SpendingPace {
  const day = Number(input.today.slice(8));
  const daysLeft = daysInMonth(input.today.slice(0, 7)) - day;
  const remaining = input.budget - input.spent;
  const averagePerDay = Math.round(input.spentToDate / day);
  const allowedPerDay = daysLeft > 0 ? Math.max(0, Math.floor(remaining / daysLeft)) : null;
  return {
    budget: input.budget, spent: input.spent, remaining, daysLeft, averagePerDay, allowedPerDay,
    cutPerDay: allowedPerDay === null ? null : Math.max(0, averagePerDay - allowedPerDay),
  };
}
