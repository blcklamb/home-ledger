import { beforeEach, describe, expect, it } from 'vitest';
import { ledger } from './support/harness.ts';

let book: ReturnType<typeof ledger>;
let owner: ReturnType<typeof book.as>;
let partner: ReturnType<typeof book.as>;
beforeEach(() => {
  book = ledger('2027-01-20T03:00:00Z');
  owner = book.as('owner');
  partner = book.as('partner');
});
const save = (body: object = {}, who = owner) =>
  who.call('saveRecurring', { name: '월세', amount: 300_000, category: '월세·이자', day: 25, ...body });
/** 세션은 30일이면 끝나므로 날짜를 옮긴 뒤 다시 로그인해서 앱을 연다. */
const open = (at: string, who: 'owner' | 'partner' = 'owner') => {
  book.clock.now = new Date(at);
  owner = book.as('owner');
  partner = book.as('partner');
  return (who === 'owner' ? owner : partner).call('overview').data;
};
const posted = () => book.store.transactions.all().map((row) => [row.date, row.amount]);

describe('고정지출 자동 등록', () => {
  it('결제일 전에는 등록하지 않고, 결제일이 되면 한 번만 등록한다', () => {
    save();
    open('2027-01-24T14:59:59Z');
    expect(posted()).toEqual([]);
    open('2027-01-24T15:00:00Z');
    open('2027-01-26T03:00:00Z');
    expect(posted()).toEqual([['2027-01-25', 300_000]]);
    expect(book.store.transactions.all()[0]).toMatchObject({
      category: '월세·이자', scope: '공동', memberId: 'owner', merchant: '월세', source: '자동',
    });
  });

  it('등록한 요청의 응답에 바로 반영한다', () => {
    save();
    expect(open('2027-01-25T03:00:00Z').budgets.find((row: any) => row.key === '월세·이자').spent).toBe(300_000);
  });

  it('이미 지난 결제일로 만들면 다음 달부터 등록한다', () => {
    save({ day: 19 });
    expect(open('2027-01-31T03:00:00Z').recurring[0].nextDate).toBe('2027-02-19');
    expect(posted()).toEqual([]);
  });

  it('만든 날이 결제일이면 이번 달부터 등록한다', () => {
    save({ day: 20 });
    open('2027-01-20T04:00:00Z');
    expect(posted()).toEqual([['2027-01-20', 300_000]]);
  });

  it('31일 결제는 짧은 달의 말일에 등록하고 다음 달에는 31일로 돌아온다', () => {
    save({ day: 31 });
    open('2027-03-31T03:00:00Z');
    expect(posted().map(([date]) => date)).toEqual(['2027-01-31', '2027-02-28', '2027-03-31']);
  });

  it('여러 달 앱을 열지 않아도 빠진 달을 각각 등록한다', () => {
    save();
    open('2027-04-01T03:00:00Z');
    expect(posted().map(([date]) => date)).toEqual(['2027-01-25', '2027-02-25', '2027-03-25']);
  });

  it('등록된 지출을 지우면 같은 달에 다시 만들지 않는다', () => {
    save();
    open('2027-01-25T03:00:00Z');
    owner.call('deleteTransaction', { id: book.store.transactions.all()[0]!.id });
    open('2027-01-27T03:00:00Z');
    expect(posted()).toEqual([]);
  });

  it('금액을 고치면 다음 등록부터 적용하고 지난 지출은 바꾸지 않는다', () => {
    const { id } = save().data;
    open('2027-01-25T03:00:00Z');
    save({ id, amount: 350_000 });
    open('2027-02-25T03:00:00Z');
    expect(posted()).toEqual([['2027-01-25', 300_000], ['2027-02-25', 350_000]]);
    expect(book.store.recurring.all()).toHaveLength(1);
  });

  it('고정지출을 지우면 더 등록하지 않고 지난 지출은 남긴다', () => {
    const { id } = save().data;
    open('2027-01-25T03:00:00Z');
    expect(owner.call('deleteRecurring', { id }).ok).toBe(true);
    open('2027-03-25T03:00:00Z');
    expect(posted()).toHaveLength(1);
  });

  it('상대방이 앱을 열어도 내 고정지출이 등록되지만 개인 항목은 상대방에게 보이지 않는다', () => {
    save({ name: '비밀보험', category: '보장보험료' });
    const seen = open('2027-01-25T03:00:00Z', 'partner');
    expect(posted()).toHaveLength(1);
    expect(JSON.stringify(seen)).not.toContain('비밀보험');
  });

  it('상대방은 공동 분류만 등록할 수 있어 개인 항목의 이름이 시트에 남지 않는다', () => {
    expect(save({ name: '비밀구독', category: 'OTT·구독' }, partner).error.code).toBe('INVALID_INPUT');
    expect(book.store.recurring.all()).toEqual([]);
    expect(save({}, partner).ok).toBe(true);
  });

  it('남의 고정지출은 고치거나 지울 수 없다', () => {
    const { id } = save().data;
    expect(save({ id, amount: 1 }, partner).error.code).toBe('NOT_FOUND');
    expect(partner.call('deleteRecurring', { id }).error.code).toBe('NOT_FOUND');
    expect(book.store.recurring.all()[0]?.amount).toBe(300_000);
  });

  it.each([{ day: 0 }, { day: 32 }, { day: 1.5 }, { day: '1' }, { amount: 0 }, { name: ' ' }, { category: '없는 분류' }])(
    '잘못된 고정지출 %j을 거부한다', (body) => {
      expect(save(body).error.code).toBe('INVALID_INPUT');
      expect(book.store.recurring.all()).toEqual([]);
    });

  it.each(['saveRecurring', 'deleteRecurring'])('단축어 토큰으로는 %s을 쓸 수 없다', (action) => {
    const token = owner.call('createDeviceToken', { label: '폰' }).data.token;
    expect(owner.call(action, { token }).error.code).toBe('FORBIDDEN');
  });
});
