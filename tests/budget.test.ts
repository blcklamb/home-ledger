import { describe, expect, it } from 'vitest';
import { BUDGETS, budgetOf, spendingPace } from '../shared/budget.ts';
import { CATEGORY_GROUPS } from '../shared/transaction.ts';

const pace = (patch: object = {}) => spendingPace({
  budget: 700_000, spent: 600_000, spentToDate: 600_000, today: '2027-04-20', ...patch,
});

describe('얼마를 더 쓸 수 있는지', () => {
  it('30일 중 20일까지 60만을 썼으면 10만이 남고, 하루 평균 3만에서 2만을 줄여야 한다', () => {
    expect(pace()).toEqual({
      budget: 700_000, spent: 600_000, remaining: 100_000, daysLeft: 10,
      averagePerDay: 30_000, allowedPerDay: 10_000, cutPerDay: 20_000,
    });
  });
  it('평균보다 여유가 있으면 줄일 금액은 0원이다', () => {
    expect(pace({ spent: 200_000, spentToDate: 200_000 })).toMatchObject({
      averagePerDay: 10_000, allowedPerDay: 50_000, cutPerDay: 0,
    });
  });
  it('예산을 정확히 다 쓰면 남은 날에 쓸 수 있는 돈은 0원이다', () => {
    expect(pace({ spent: 700_000, spentToDate: 700_000 })).toMatchObject({ remaining: 0, allowedPerDay: 0, cutPerDay: 35_000 });
  });
  it('예산을 넘기면 초과액을 음수로 보여주고 하루 허용액은 0원으로 둔다', () => {
    expect(pace({ spent: 750_000, spentToDate: 750_000 })).toMatchObject({ remaining: -50_000, allowedPerDay: 0, cutPerDay: 37_500 });
  });
  it('말일에는 남은 날이 없어 하루 허용액을 계산하지 않는다', () => {
    expect(pace({ today: '2027-04-30' })).toMatchObject({ remaining: 100_000, daysLeft: 0, allowedPerDay: null, cutPerDay: null });
  });
  it('1일에는 오늘 쓴 돈이 그대로 평균이 된다', () => {
    expect(pace({ today: '2027-04-01', spent: 5_000, spentToDate: 5_000 })).toMatchObject({ averagePerDay: 5_000, daysLeft: 29 });
  });
  it('윤년 2월은 29일로 계산한다', () => {
    expect(pace({ today: '2028-02-20' }).daysLeft).toBe(9);
    expect(pace({ today: '2027-02-20' }).daysLeft).toBe(8);
  });
  it('미리 적은 이후 날짜의 지출은 남은 돈에서 빼지만 평균에는 넣지 않는다', () => {
    expect(pace({ spentToDate: 400_000 })).toMatchObject({ remaining: 100_000, averagePerDay: 20_000 });
  });
  it('하루 허용액은 예산을 넘지 않도록 원 단위로 내림한다', () => {
    expect(pace({ budget: 700_001, spent: 600_000, today: '2027-04-23' }).allowedPerDay).toBe(14_285);
  });
});

describe('분류와 예산 묶음', () => {
  it('모든 분류가 정확히 하나의 예산에 속한다', () => {
    const inBudgets = BUDGETS.flatMap((budget) => [...budget.categories]).sort();
    const all = CATEGORY_GROUPS.flatMap((group) => [...group.categories]).sort();
    expect(inBudgets).toEqual(all);
  });
  it.each([
    ['데이트', '식비·생활'], ['경조사·선물', '용돈'], ['교통', '통신·교통'], ['여행', '여행'],
    ['생활·식비', '식비·생활'], ['데이트·여행', '식비·생활'], ['통신·교통', '통신·교통'],
  ])('%s 지출은 %s 예산에서 뺀다', (category, key) => {
    expect(budgetOf(category)?.key).toBe(key);
  });
  it('시트에서 직접 고친 모르는 분류는 예산을 지어내지 않는다', () => {
    expect(budgetOf('모르는 분류')).toBeNull();
  });
});
