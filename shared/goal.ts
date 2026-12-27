export interface GoalInput {
  current: number;
  monthly: number;
  target: number;
  monthsLeft: number;
}

export interface GoalProjection {
  projected: number;
  shortfall: number;
  /** 월 저축이 없어 도달할 수 없으면 null */
  monthsToTarget: number | null;
  /** 기한이 지나 계산할 수 없으면 null */
  requiredMonthly: number | null;
  monthlyGap: number | null;
}

/** 모든 금액은 원 단위이며 투자 수익률은 반영하지 않는다. */
export function projectGoal({ current, monthly, target, monthsLeft }: GoalInput): GoalProjection {
  if (![current, monthly, target, monthsLeft].every(Number.isFinite)) throw new RangeError('목표 계산에는 숫자가 필요합니다');
  if (target <= 0 || current < 0 || monthly < 0) throw new RangeError('목표액은 0보다 크고 자산과 저축액은 0 이상이어야 합니다');

  const months = Math.max(0, Math.floor(monthsLeft));
  const remaining = Math.max(0, target - current);
  const projected = current + monthly * months;

  let requiredMonthly: number | null = null;
  if (remaining === 0) requiredMonthly = 0;
  else if (months > 0) requiredMonthly = Math.ceil(remaining / months);

  let monthsToTarget: number | null = null;
  if (remaining === 0) monthsToTarget = 0;
  else if (monthly > 0) monthsToTarget = Math.ceil(remaining / monthly);

  return {
    projected,
    shortfall: Math.max(0, target - projected),
    monthsToTarget,
    requiredMonthly,
    monthlyGap: requiredMonthly === null ? null : Math.max(0, requiredMonthly - monthly),
  };
}
