import { describe, expect, it } from 'vitest';
import { spendingPace } from '../shared/budget.ts';
import { describePace } from '../web/pace-text.ts';

const at = (spent: number, today = '2027-04-20') =>
  describePace(spendingPace({ budget: 700_000, spent, spentToDate: spent, today }));

describe('남은 예산 안내 문구', () => {
  it('평균보다 줄여야 하면 하루 허용액과 줄일 금액을 알려준다', () => {
    expect(at(600_000)).toEqual({
      label: '이번 달 더 쓸 수 있는 돈', amount: 100_000, over: false,
      daily: '내일부터 10일 동안 하루 10,000원까지',
      advice: '지금까지 하루 평균 30,000원을 썼습니다. 하루 20,000원씩 덜 써야 합니다.',
    });
  });
  it('여유가 있으면 줄이라고 하지 않는다', () => {
    expect(at(200_000).advice).toBe('지금까지 하루 평균 10,000원을 썼습니다. 이대로 쓰면 예산 안에서 마칩니다.');
  });
  it('예산을 넘기면 초과액을 양수로 보여준다', () => {
    expect(at(750_000)).toMatchObject({ label: '이번 달 예산을 넘긴 돈', amount: 50_000, over: true, daily: '남은 10일은 쓸 수 있는 예산이 없습니다' });
  });
  it('예산을 딱 맞게 쓰면 초과가 아니라 남은 돈 0원으로 보여준다', () => {
    expect(at(700_000)).toMatchObject({ amount: 0, over: false, daily: '남은 10일은 쓸 수 있는 예산이 없습니다' });
  });
  it('말일에는 하루 허용액 대신 마지막 날임을 알려준다', () => {
    expect(at(600_000, '2027-04-30')).toMatchObject({
      daily: '오늘이 이번 달 마지막 날입니다', advice: '이번 달은 하루 평균 20,000원을 썼습니다.',
    });
  });
});
