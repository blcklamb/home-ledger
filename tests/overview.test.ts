import { beforeEach, describe, expect, it } from 'vitest';
import { ledger } from './support/harness.ts';

let book: ReturnType<typeof ledger>;
let owner: ReturnType<typeof book.as>;
let partner: ReturnType<typeof book.as>;
beforeEach(() => {
  book = ledger('2027-04-20T03:00:00Z');
  owner = book.as('owner');
  partner = book.as('partner');
});
const overview = (who: typeof owner) => who.call('overview').data;
const budget = (who: typeof owner, key: string) => overview(who).budgets.find((item: any) => item.key === key);

describe('이번 달 요약', () => {
  it('변동 예산만 합쳐 더 쓸 수 있는 돈을 계산한다', () => {
    owner.call('saveBudgets', { budgets: { '식비·생활': 500_000, 용돈: 200_000, '월세·이자': 400_000 } });
    owner.add({ amount: 450_000, category: '외식·배달' });
    owner.add({ amount: 150_000, category: '용돈' });
    owner.add({ amount: 400_000, category: '월세·이자' });
    owner.add({ amount: 90_000, category: '여행' });
    expect(overview(owner).pace).toMatchObject({
      budget: 700_000, spent: 600_000, remaining: 100_000, averagePerDay: 30_000, allowedPerDay: 10_000, cutPerDay: 20_000,
    });
    expect(budget(owner, '월세·이자')).toMatchObject({ amount: 400_000, spent: 400_000 });
  });

  it('내 예산에는 내가 쓴 공동 지출만 들어간다', () => {
    owner.call('saveBudgets', { budgets: { '식비·생활': 500_000 } });
    owner.add({ amount: 30_000 });
    partner.add({ amount: 70_000 });
    expect(budget(owner, '식비·생활').spent).toBe(30_000);
    expect(budget(partner, '식비·생활')).toMatchObject({ amount: null, spent: 70_000 });
  });

  it('상대방의 개인 합계는 상대방의 용돈 예산에서 빠진다', () => {
    partner.call('saveBudgets', { budgets: { 용돈: 100_000 } });
    partner.add({ amount: 40_000, category: '쇼핑·미용' });
    expect(budget(partner, '용돈').spent).toBe(40_000);
    expect(overview(partner).pace).toMatchObject({ remaining: 60_000, averagePerDay: 2_000 });
  });

  it('예산이 없으면 쓸 수 있는 돈을 지어내지 않는다', () => {
    owner.add({ amount: 30_000 });
    expect(overview(owner).pace).toBeNull();
  });

  it('지난달 지출은 이번 달 예산에서 빼지 않는다', () => {
    owner.call('saveBudgets', { budgets: { '식비·생활': 500_000 } });
    owner.add({ amount: 30_000, date: '2027-03-31' });
    expect(overview(owner).pace.spent).toBe(0);
  });

  it('예산을 다시 저장하면 값을 바꾸고 다른 예산은 유지한다', () => {
    owner.call('saveBudgets', { budgets: { '식비·생활': 500_000, 용돈: 1 } });
    owner.call('saveBudgets', { budgets: { '식비·생활': 0 } });
    expect(budget(owner, '식비·생활').amount).toBe(0);
    expect(budget(owner, '용돈').amount).toBe(1);
    expect(book.store.budgets.all()).toHaveLength(2);
  });

  it.each([{ 없는예산: 1 }, { 용돈: -1 }, { 용돈: 1.5 }, { 용돈: '1' }, null, []])('잘못된 예산 %j은 하나도 저장하지 않는다', (budgets) => {
    const mixed = budgets && !Array.isArray(budgets) ? { '식비·생활': 1, ...budgets } : budgets;
    expect(owner.call('saveBudgets', { budgets: mixed }).error.code).toBe('INVALID_INPUT');
    expect(book.store.budgets.all()).toHaveLength(0);
  });
});

describe('자산과 집 자금', () => {
  const save = (who: typeof owner, body: object) => who.call('saveAsset', { name: '적금', purpose: '집', balance: 1_000_000, ...body });

  it('상대방에게는 집 자금만 보이고 내 다른 자산은 응답에 없다', () => {
    save(owner, { name: '공동목표적금' });
    save(owner, { name: '비공개연금', purpose: '기타', balance: 7_654_321 });
    const response = partner.call('overview');
    expect(response.data.assets.map((item: any) => item.name)).toEqual(['공동목표적금']);
    expect(JSON.stringify(response)).not.toMatch(/비공개연금|7654321/);
    expect(overview(owner).assets).toHaveLength(2);
  });

  it('같은 달에는 덮어쓰고 다음 달에는 기록을 남기며 최신 잔액만 합산한다', () => {
    const { id } = save(owner, {}).data;
    save(owner, { id, balance: 1_100_000 });
    expect(book.store.assets.all()).toHaveLength(1);
    book.clock.now = new Date('2027-05-01T03:00:00Z');
    save(owner, { id, balance: 1_300_000 });
    expect(book.store.assets.all().map((row) => [row.month, row.balance])).toEqual([['2027-04', 1_100_000], ['2027-05', 1_300_000]]);
    expect(overview(owner).homeFund).toBe(1_300_000);
  });

  it('집 자금에서 다른 용도로 바꾸면 상대방에게 더는 보이지 않는다', () => {
    const { id } = save(owner, {}).data;
    book.clock.now = new Date('2027-05-01T03:00:00Z');
    save(owner, { id, purpose: '기타' });
    expect(overview(partner).assets).toHaveLength(0);
    expect(overview(partner).homeFund).toBe(0);
  });

  it('상대방의 집 자금 외 자산은 시트 주인이 볼 수 있으므로 저장하지 않는다', () => {
    expect(save(partner, { purpose: '기타' }).error.code).toBe('INVALID_INPUT');
    const { id } = save(partner, { balance: 2_000_000 }).data;
    expect(save(partner, { id, purpose: '기타' }).error.code).toBe('INVALID_INPUT');
    expect(book.store.assets.all()).toMatchObject([{ purpose: '집', balance: 2_000_000 }]);
  });

  it('두 사람의 집 자금을 합쳐 양쪽에 같은 금액으로 보여준다', () => {
    save(owner, { balance: 4_000_000 });
    save(partner, { balance: 2_500_000 });
    expect(overview(owner).homeFund).toBe(6_500_000);
    expect(overview(partner).homeFund).toBe(6_500_000);
  });

  it('상대방의 자산은 고치거나 지울 수 없다', () => {
    const { id } = save(owner, {}).data;
    expect(save(partner, { id, balance: 0 }).error.code).toBe('NOT_FOUND');
    expect(partner.call('deleteAsset', { id }).error.code).toBe('NOT_FOUND');
    expect(owner.call('deleteAsset', { id }).ok).toBe(true);
    expect(overview(owner).homeFund).toBe(0);
  });

  it.each([{ balance: -1 }, { balance: '1' }, { name: '' }, { purpose: '여행' }])('잘못된 자산 %j을 거부한다', (body) => {
    expect(save(owner, body).error.code).toBe('INVALID_INPUT');
  });
});

describe('목표', () => {
  it('두 사람의 저축에서 여행 적립을 뺀 금액으로 집 자금을 예측한다', () => {
    owner.call('saveGoal', { target: 100_000_000, deadline: '2030-04' });
    owner.call('savePlan', { saving: 1_500_000, travel: 100_000 });
    partner.call('savePlan', { saving: 600_000, travel: 0 });
    owner.call('saveAsset', { name: '적금', purpose: '집', balance: 10_000_000 });
    expect(overview(partner).goal).toMatchObject({
      target: 100_000_000, deadline: '2030-04', monthly: 2_000_000, projected: 82_000_000,
      shortfall: 18_000_000, monthsToTarget: 45, monthlyGap: 500_000,
    });
  });
  it('목표를 정하기 전에는 예측하지 않는다', () => {
    expect(overview(owner).goal).toBeNull();
  });
  it.each([{ target: 0, deadline: '2030-04' }, { target: 1, deadline: '2030-13' }])('잘못된 목표 %j을 거부한다', (body) => {
    expect(owner.call('saveGoal', body).error.code).toBe('INVALID_INPUT');
  });
  it('여행 적립이 저축액보다 크면 거부한다', () => {
    expect(owner.call('savePlan', { saving: 100, travel: 101 }).error.code).toBe('INVALID_INPUT');
  });
});

describe('거래 수정과 삭제', () => {
  const only = () => book.store.transactions.all()[0]!;

  it('내 거래의 금액과 분류를 고치고 작성자와 입력 경로는 유지한다', () => {
    owner.add({ amount: 1_000 });
    const before = only();
    expect(owner.call('updateTransaction', { id: before.id, amount: 2_000, category: '데이트', date: '2027-04-19' }).ok).toBe(true);
    expect(only()).toEqual({ ...before, amount: 2_000, category: '데이트', date: '2027-04-19' });
  });

  it('잘못된 값으로 고치면 원래 거래가 남는다', () => {
    owner.add({ amount: 1_000 });
    const before = only();
    expect(owner.call('updateTransaction', { id: before.id, amount: 0, category: '데이트' }).error.code).toBe('INVALID_INPUT');
    expect(only()).toEqual(before);
  });

  it('상대방이 쓴 공동 거래는 고치거나 지울 수 없다', () => {
    owner.add({});
    const { id } = only();
    expect(partner.call('updateTransaction', { id, amount: 1, category: '장보기' }).error.code).toBe('NOT_FOUND');
    expect(partner.call('deleteTransaction', { id }).error.code).toBe('NOT_FOUND');
    expect(book.store.transactions.all()).toHaveLength(1);
  });

  it('지운 거래는 같은 요청이 다시 와도 되살아나지 않는다', () => {
    owner.add({ requestId: 'request-1' });
    expect(owner.call('deleteTransaction', { id: 'request-1' }).ok).toBe(true);
    expect(owner.add({ requestId: 'request-1' }).data.duplicate).toBe(true);
    expect(book.store.transactions.all()).toHaveLength(0);
  });

  it('상대방이 공동 거래를 개인으로 바꾸면 상세를 지우고 합계에만 더한다', () => {
    partner.add({ amount: 5_000, merchant: '비밀가게' });
    partner.call('updateTransaction', { id: only().id, amount: 5_000, category: '장보기', scope: '개인', date: '2027-04-20' });
    expect(book.store.transactions.all()).toHaveLength(0);
    expect(book.store.personalTotals.all()).toEqual([{ month: '2027-04', memberId: 'partner', total: 5_000 }]);
  });

  it('상대방은 잘못 더한 개인 합계를 직접 고칠 수 있고 나는 고칠 수 없다', () => {
    partner.add({ amount: 5_000, scope: '개인' });
    expect(partner.call('setPersonalTotal', { month: '2027-04', total: 3_000 }).ok).toBe(true);
    expect(book.store.personalTotals.all()[0]?.total).toBe(3_000);
    expect(owner.call('setPersonalTotal', { month: '2027-04', total: 1 }).error.code).toBe('FORBIDDEN');
  });
});

describe('상대방의 개인 지출', () => {
  it('단축어로 보낸 개인 지출도 사용처 없이 합계만 남고, 내 요약에는 나오지 않는다', () => {
    const token = partner.call('createDeviceToken', { label: '상대방 폰' }).data.token;
    partner.add({ token, amount: '12,000', category: '의료·건강', merchant: '비밀병원', memo: '비밀메모' });
    partner.add({ token, amount: 8_000, category: '쇼핑·미용' });
    expect(book.store.personalTotals.all()).toEqual([{ month: '2027-04', memberId: 'partner', total: 20_000 }]);
    expect(JSON.stringify([book.store.transactions.all(), book.store.requests.all(), book.store.personalTotals.all()]))
      .not.toMatch(/비밀|의료|쇼핑/);
    expect(overview(partner).personalTotal).toBe(20_000);
    expect(overview(owner)).toMatchObject({ personalTotal: 0, transactions: [] });
  });

  it('지난달 날짜로 적은 개인 지출은 지난달 합계에 더한다', () => {
    partner.add({ amount: 1_000, scope: '개인', date: '2027-03-31' });
    partner.add({ amount: 2_000, scope: '개인', date: '2027-04-01' });
    expect(book.store.personalTotals.all().map((row) => [row.month, row.total])).toEqual([['2027-03', 1_000], ['2027-04', 2_000]]);
  });
});

describe('단축어 권한', () => {
  it.each(['overview', 'saveBudgets', 'saveAsset', 'deleteAsset', 'saveGoal', 'savePlan', 'updateTransaction', 'deleteTransaction', 'setPersonalTotal'])(
    '단축어 토큰으로는 %s을 쓸 수 없다', (action) => {
      const token = owner.call('createDeviceToken', { label: '폰' }).data.token;
      expect(owner.call(action, { token }).error.code).toBe('FORBIDDEN');
    });
});
