export type Scope = '공동' | '개인';
export type Source = '웹' | '단축어' | '자동';

export const CATEGORY_GROUPS = [
  { name: '식비·생활', scope: '공동', categories: ['장보기', '외식·배달', '카페·간식', '생활용품'] },
  { name: '주거', scope: '공동', categories: ['월세·이자', '공과금'] },
  { name: '함께', scope: '공동', categories: ['데이트', '여행'] },
  { name: '개인', scope: '개인', categories: ['교통', '쇼핑·미용', '의료·건강', '자기계발·취미', '경조사·선물', '용돈'] },
  { name: '개인 고정', scope: '개인', categories: ['통신', 'OTT·구독', '보장보험료'] },
] as const satisfies readonly { name: string; scope: Scope; categories: readonly string[] }[];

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
  return CATEGORY_GROUPS.find((group) => (group.categories as readonly string[]).includes(category))?.scope ?? null;
}
