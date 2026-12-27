import type { BudgetKey } from '../shared/budget.ts';
import type { AssetPurpose } from '../shared/overview.ts';
import type { Scope, Transaction } from '../shared/transaction.ts';

export interface Member { id: string; role: 'owner' | 'partner'; email: string; sub: string }
export interface Token {
  id: string; hash: string; memberId: string; kind: 'session' | 'device';
  label: string; createdAt: string; expiresAt: string; revokedAt: string;
}
export interface PersonalTotal { month: string; memberId: string; total: number }
export interface ProcessedRequest { id: string }

export interface BudgetRow { memberId: string; key: BudgetKey; amount: number }
/** 자산의 월별 잔액. 같은 자산은 달이 바뀌어도 ID가 같다. */
export interface AssetSnapshot { id: string; memberId: string; name: string; purpose: AssetPurpose; month: string; balance: number }
export interface Goal { id: '집'; target: number; deadline: string }
export interface SavingPlan { memberId: string; saving: number; travel: number }

/** nextMonth는 다음에 등록할 달이다. */
export interface Recurring {
  id: string; memberId: string; name: string; amount: number; category: string; scope: Scope; day: number; nextMonth: string;
}

export interface Table<T extends object> {
  all(): T[];
  append(row: T): void;
  update(matches: (row: T) => boolean, patch: Partial<T>): boolean;
  /** 지운 행의 수를 돌려준다. */
  remove(matches: (row: T) => boolean): number;
}

export interface Store {
  members: Table<Member>;
  tokens: Table<Token>;
  transactions: Table<Transaction>;
  personalTotals: Table<PersonalTotal>;
  /** 재전송된 요청을 걸러내기 위한 ID만 저장한다. */
  requests: Table<ProcessedRequest>;
  budgets: Table<BudgetRow>;
  assets: Table<AssetSnapshot>;
  goals: Table<Goal>;
  plans: Table<SavingPlan>;
  recurring: Table<Recurring>;
}
