import { describe, expect, it } from 'vitest';
import { projectGoal } from '../shared/goal.ts';

const MAN = 10_000;
const plan = { current: 1_000 * MAN, monthly: 200 * MAN, target: 10_000 * MAN, monthsLeft: 36 };

describe('집 자금 목표 예측', () => {
  it('기한 시점의 예상 금액과 부족액을 계산한다', () => {
    expect(projectGoal(plan)).toMatchObject({ projected: 8_200 * MAN, shortfall: 1_800 * MAN });
  });
  it('같은 속도로 목표에 닿는 달수를 올림한다', () => {
    expect(projectGoal(plan).monthsToTarget).toBe(45);
    expect(projectGoal({ ...plan, target: plan.target + 1 }).monthsToTarget).toBe(46);
  });
  it('기한 안에 필요한 월 저축액과 월 부족액을 계산한다', () => {
    expect(projectGoal(plan)).toMatchObject({ requiredMonthly: 250 * MAN, monthlyGap: 50 * MAN });
  });
  it('나누어떨어지지 않는 필요 저축액은 원 단위로 올림한다', () => {
    expect(projectGoal({ current: 0, monthly: 0, target: 100, monthsLeft: 3 }).requiredMonthly).toBe(34);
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
    expect(projectGoal({ ...plan, monthsLeft: 0 })).toMatchObject({
      projected: 1_000 * MAN, requiredMonthly: null, monthlyGap: null,
    });
  });
  it('목표액이 0 이하이거나 숫자가 아니면 거부한다', () => {
    expect(() => projectGoal({ ...plan, target: 0 })).toThrow(RangeError);
    expect(() => projectGoal({ ...plan, monthly: Number.NaN })).toThrow(RangeError);
  });
});
