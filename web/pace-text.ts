import type { SpendingPace } from '../shared/budget.ts';

const format = new Intl.NumberFormat('ko-KR');
export const won = (amount: number) => `${format.format(amount)}원`;

export function describePace(pace: SpendingPace) {
  const over = pace.remaining < 0;
  const average = won(pace.averagePerDay);
  let daily = `내일부터 ${pace.daysLeft}일 동안 하루 ${won(pace.allowedPerDay ?? 0)}까지`;
  if (pace.allowedPerDay === null) daily = '오늘이 이번 달 마지막 날입니다';
  else if (pace.allowedPerDay === 0) daily = `남은 ${pace.daysLeft}일은 쓸 수 있는 예산이 없습니다`;

  let advice = `지금까지 하루 평균 ${average}을 썼습니다. 이대로 쓰면 예산 안에서 마칩니다.`;
  if (pace.cutPerDay === null) advice = `이번 달은 하루 평균 ${average}을 썼습니다.`;
  else if (pace.cutPerDay > 0) advice = `지금까지 하루 평균 ${average}을 썼습니다. 하루 ${won(pace.cutPerDay)}씩 덜 써야 합니다.`;

  return { label: over ? '이번 달 예산을 넘긴 돈' : '이번 달 더 쓸 수 있는 돈', amount: Math.abs(pace.remaining), over, daily, advice };
}
