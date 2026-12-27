import { describe, expect, it } from 'vitest';
import { projectGoal } from '../shared/goal.ts';

const MAN = 10_000;
const plan = { current: 790 * MAN, monthly: 251 * MAN, target: 12_000 * MAN, monthsLeft: 36 };

describe('집 자금 목표 예측', () => {
  it('790만에서 월 251만씩 36개월이면 9,826만이고 2,174만이 부족하다', () => {
    const result = projectGoal(plan);
    expect(result.projected).toBe(9_826 * MAN);
    expect(result.shortfall).toBe(2_174 * MAN);
  });

  it('같은 속도로 1억 2,000만까지 45개월이 걸린다', () => {
    expect(projectGoal(plan).monthsToTarget).toBe(45);
  });

  it('기한 안에 필요한 월 저축액을 원 단위로 올림하고 월 부족액을 계산한다', () => {
    const result = projectGoal(plan);
    expect(result.requiredMonthly).toBe(3_113_889);
    expect(result.monthlyGap).toBe(603_889);
  });

  it('월 저축이 0원이면 달성 시점을 정할 수 없다', () => {
    expect(projectGoal({ ...plan, monthly: 0 }).monthsToTarget).toBeNull();
  });

  it('자산이 목표와 같으면 이미 달성한 것으로 본다', () => {
    expect(projectGoal({ ...plan, current: plan.target })).toMatchObject({
      shortfall: 0, monthsToTarget: 0, requiredMonthly: 0, monthlyGap: 0,
    });
  });

  it('기한이 지났고 미달성이면 필요한 월 저축액을 계산하지 않는다', () => {
    const result = projectGoal({ ...plan, monthsLeft: 0 });
    expect(result.projected).toBe(790 * MAN);
    expect(result.requiredMonthly).toBeNull();
    expect(result.monthlyGap).toBeNull();
  });

  it('목표액이 0 이하이거나 숫자가 아니면 거부한다', () => {
    expect(() => projectGoal({ ...plan, target: 0 })).toThrow(RangeError);
    expect(() => projectGoal({ ...plan, monthly: Number.NaN })).toThrow(RangeError);
  });
});
