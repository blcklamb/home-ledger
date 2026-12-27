import type { BudgetKey, BudgetKind, SpendingPace } from './budget.ts';
import type { GoalProjection } from './goal.ts';
import type { Transaction } from './transaction.ts';

export type AssetPurpose = '집' | '기타';

/** 서버가 요청한 사람에게 보여도 되는 것만 담아 보내는 요약 */
export interface Overview {
  memberId: string;
  role: 'owner' | 'partner';
  today: string;
  pace: SpendingPace | null;
  budgets: { key: BudgetKey; kind: BudgetKind; amount: number | null; spent: number }[];
  assets: { id: string; name: string; purpose: AssetPurpose; balance: number; month: string; mine: boolean }[];
  homeFund: number;
  goal: (GoalProjection & { target: number; deadline: string; monthly: number }) | null;
  plan: { saving: number; travel: number };
  /** 요청한 사람이 등록한 고정지출 */
  recurring: { id: string; name: string; amount: number; category: string; day: number; nextDate: string }[];
  transactions: Transaction[];
  personalTotal: number;
}
