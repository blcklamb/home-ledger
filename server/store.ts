import type { Transaction } from '../shared/transaction.ts';

export interface Member { id: string; role: 'owner' | 'partner'; email: string; sub: string }
export interface Token {
  id: string; hash: string; memberId: string; kind: 'session' | 'device';
  label: string; createdAt: string; expiresAt: string; revokedAt: string;
}
export interface PersonalTotal { month: string; memberId: string; total: number }
export interface ProcessedRequest { id: string }

export interface Table<T extends object> {
  all(): T[];
  append(row: T): void;
  update(matches: (row: T) => boolean, patch: Partial<T>): boolean;
}

export interface Store {
  members: Table<Member>;
  tokens: Table<Token>;
  transactions: Table<Transaction>;
  personalTotals: Table<PersonalTotal>;
  /** 재전송된 요청을 걸러내기 위한 ID만 저장한다. */
  requests: Table<ProcessedRequest>;
}
