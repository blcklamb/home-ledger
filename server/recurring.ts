import { addMonths, daysInMonth, koreanDate } from '../shared/date.ts';
import type { Overview } from '../shared/overview.ts';
import { defaultScope } from '../shared/transaction.ts';
import { ApiError, spentAmount, text, type Request } from './input.ts';
import type { Member, Recurring, Store } from './store.ts';

/** 31일 결제는 짧은 달의 말일로 당긴다. */
const dueDate = (month: string, day: number) => `${month}-${String(Math.min(day, daysInMonth(month))).padStart(2, '0')}`;

export function createRecurring(store: Store, now: () => Date, newId: () => string) {
  /** 결제일이 지난 고정지출을 모두 등록한다. 앱을 열지 않은 달도 빠뜨리지 않는다. */
  function postDue(): void {
    const today = koreanDate(now());
    for (const item of store.recurring.all()) {
      let month = item.nextMonth;
      for (; dueDate(month, item.day) <= today; month = addMonths(month, 1)) post(item, month);
      if (month !== item.nextMonth) store.recurring.update((row) => row.id === item.id, { nextMonth: month });
    }
  }

  function post(item: Recurring, month: string): void {
    // 등록 도중 멈췄다가 다시 실행돼도 같은 달을 두 번 넣지 않는다.
    const id = `fixed:${item.id}:${month}`;
    if (store.requests.all().some((row) => row.id === id)) return;
    store.requests.append({ id });
    store.transactions.append({
      id, date: dueDate(month, item.day), amount: item.amount, category: item.category, scope: item.scope,
      memberId: item.memberId, merchant: item.name, memo: '', source: '자동',
    });
  }

  function save(member: Member, request: Request) {
    const name = text(request, 'name', 40, 1);
    const amount = spentAmount(request.amount);
    const category = text(request, 'category', 30, 1);
    const scope = defaultScope(category);
    if (!scope) throw new ApiError('INVALID_INPUT', '분류를 확인해 주세요');
    // 상대방의 개인 지출은 월 합계만 남기기로 했으므로 이름이 저장되는 고정지출로 받지 않는다.
    if (member.role === 'partner' && scope === '개인') throw new ApiError('INVALID_INPUT', '공동 분류만 자동 등록할 수 있습니다');
    const day = request.day;
    if (typeof day !== 'number' || !Number.isInteger(day) || day < 1 || day > 31) {
      throw new ApiError('INVALID_INPUT', '결제일은 1일부터 31일 사이로 입력해 주세요');
    }
    const values = { name, amount, category, scope, day };
    const id = text(request, 'id', 40);
    if (id) {
      if (!store.recurring.update((row) => row.id === id && row.memberId === member.id, values)) throw notFound();
      return { id };
    }
    const today = koreanDate(now());
    const month = today.slice(0, 7);
    const created = { id: newId(), memberId: member.id, ...values, nextMonth: dueDate(month, day) >= today ? month : addMonths(month, 1) };
    store.recurring.append(created);
    return { id: created.id };
  }

  function remove(member: Member, request: Request) {
    const id = text(request, 'id', 40, 1);
    if (!store.recurring.remove((row) => row.id === id && row.memberId === member.id)) throw notFound();
    return {};
  }

  function list(member: Member): Overview['recurring'] {
    return store.recurring.all().filter((row) => row.memberId === member.id)
      .map(({ id, name, amount, category, day, nextMonth }) => ({ id, name, amount, category, day, nextDate: dueDate(nextMonth, day) }));
  }

  const notFound = () => new ApiError('NOT_FOUND', '고정지출을 찾을 수 없습니다');
  return { postDue, save, remove, list };
}
