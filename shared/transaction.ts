export type Scope = '공동' | '개인';
export type Source = '웹' | '단축어';

export const CATEGORIES = [
  { name: '생활·식비', scope: '공동' },
  { name: '월세·이자', scope: '공동' },
  { name: '공과금', scope: '공동' },
  { name: '데이트·여행', scope: '공동' },
  { name: '용돈', scope: '개인' },
  { name: 'OTT·구독', scope: '개인' },
  { name: '통신·교통', scope: '개인' },
  { name: '보장보험료', scope: '개인' },
] as const satisfies readonly { name: string; scope: Scope }[];

export interface Transaction {
  id: string;
  date: string;
  amount: number;
  category: string;
  scope: Scope;
  memberId: string;
  merchant: string;
  memo: string;
  source: Source;
}

export function defaultScope(category: string): Scope | null {
  return CATEGORIES.find((item) => item.name === category)?.scope ?? null;
}
