import { BUDGETS, budgetOf, spendingPace } from '../shared/budget.ts';
import { isValidMonth, koreanDate, monthsBetween } from '../shared/date.ts';
import { projectGoal } from '../shared/goal.ts';
import type { Overview } from '../shared/overview.ts';
import { ApiError, text, wonOrZero, type Request } from './input.ts';
import { createRecurring } from './recurring.ts';
import type { Member, Store } from './store.ts';
import { canSeeTransaction, visibleAssets } from './visibility.ts';

export function createPlanning(store: Store, now: () => Date, newId: () => string) {
  const recurring = createRecurring(store, now, newId);

  function overview(member: Member): Overview {
    recurring.postDue();
    const today = koreanDate(now());
    const month = today.slice(0, 7);
    const thisMonth = store.transactions.all()
      .filter((row) => row.date.startsWith(`${month}-`) && canSeeTransaction(member, row))
      .sort((a, b) => b.date.localeCompare(a.date));
    const mine = thisMonth.filter((row) => row.memberId === member.id);
    const personalTotal = store.personalTotals.all()
      .find((row) => row.month === month && row.memberId === member.id)?.total ?? 0;
    const saved = store.budgets.all().filter((row) => row.memberId === member.id);

    const budgets = BUDGETS.map(({ key, kind }) => {
      const rows = mine.filter((row) => budgetOf(row.category)?.key === key);
      // 상대방의 개인 지출은 분류 없이 합계만 남으므로 용돈으로 본다.
      const undated = key === '용돈' ? personalTotal : 0;
      const sum = (items: typeof rows) => items.reduce((total, row) => total + row.amount, undated);
      return {
        key, kind, amount: saved.find((row) => row.key === key)?.amount ?? null,
        spent: sum(rows), spentToDate: sum(rows.filter((row) => row.date <= today)),
      };
    });
    const variable = budgets.filter((row) => row.kind === '변동' && row.amount !== null);
    const pace = variable.length === 0 ? null : spendingPace({
      today,
      budget: variable.reduce((total, row) => total + (row.amount ?? 0), 0),
      spent: variable.reduce((total, row) => total + row.spent, 0),
      spentToDate: variable.reduce((total, row) => total + row.spentToDate, 0),
    });

    const assets = visibleAssets(member, store.assets.all());
    const homeFund = assets.filter((row) => row.purpose === '집').reduce((total, row) => total + row.balance, 0);
    const plans = store.plans.all();
    const monthly = plans.reduce((total, row) => total + row.saving - row.travel, 0);
    const goal = store.goals.all()[0];
    const own = plans.find((row) => row.memberId === member.id);
    return {
      memberId: member.id, role: member.role, today, pace,
      budgets: budgets.map(({ spentToDate: _, ...row }) => row),
      assets: assets.map(({ memberId, ...row }) => ({ ...row, mine: memberId === member.id })),
      homeFund,
      goal: goal ? {
        target: goal.target, deadline: goal.deadline, monthly,
        ...projectGoal({ current: homeFund, monthly, target: goal.target, monthsLeft: monthsBetween(month, goal.deadline) }),
      } : null,
      plan: { saving: own?.saving ?? 0, travel: own?.travel ?? 0 },
      recurring: recurring.list(member),
      transactions: thisMonth, personalTotal,
    };
  }

  function saveBudgets(member: Member, request: Request) {
    const input = request.budgets;
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new ApiError('INVALID_INPUT', '예산을 확인해 주세요');
    const changes = Object.entries(input).map(([key, value]) => {
      const known = BUDGETS.find((budget) => budget.key === key);
      if (!known) throw new ApiError('INVALID_INPUT', '없는 예산 항목입니다');
      return { memberId: member.id, key: known.key, amount: wonOrZero(value, key) };
    });
    for (const change of changes) {
      const updated = store.budgets.update((row) => row.memberId === member.id && row.key === change.key, { amount: change.amount });
      if (!updated) store.budgets.append(change);
    }
    return {};
  }

  function saveAsset(member: Member, request: Request) {
    const name = text(request, 'name', 40, 1);
    const purpose = text(request, 'purpose', 2);
    if (purpose !== '집' && purpose !== '기타') throw new ApiError('INVALID_INPUT', '자산의 용도를 확인해 주세요');
    // 시트 주인은 모든 탭을 볼 수 있어, 상대방의 비공개 자산은 받지 않는다.
    if (member.role === 'partner' && purpose !== '집') throw new ApiError('INVALID_INPUT', '집 자금만 등록할 수 있습니다');
    const balance = wonOrZero(request.balance, '잔액');
    const given = text(request, 'id', 40);
    if (given && !store.assets.all().some((row) => row.id === given && row.memberId === member.id)) {
      throw new ApiError('NOT_FOUND', '자산을 찾을 수 없습니다');
    }
    const id = given || newId();
    const month = koreanDate(now()).slice(0, 7);
    if (!store.assets.update((row) => row.id === id && row.month === month, { name, purpose, balance })) {
      store.assets.append({ id, memberId: member.id, name, purpose, month, balance });
    }
    return { id };
  }

  function deleteAsset(member: Member, request: Request) {
    const id = text(request, 'id', 40, 1);
    if (!store.assets.remove((row) => row.id === id && row.memberId === member.id)) throw new ApiError('NOT_FOUND', '자산을 찾을 수 없습니다');
    return {};
  }

  function saveGoal(_member: Member, request: Request) {
    const target = wonOrZero(request.target, '목표');
    const deadline = text(request, 'deadline', 7);
    if (target === 0) throw new ApiError('INVALID_INPUT', '목표 금액은 1원 이상이어야 합니다');
    if (!isValidMonth(deadline)) throw new ApiError('INVALID_INPUT', '목표 기한을 확인해 주세요');
    if (!store.goals.update((row) => row.id === '집', { target, deadline })) store.goals.append({ id: '집', target, deadline });
    return {};
  }

  function savePlan(member: Member, request: Request) {
    const saving = wonOrZero(request.saving, '월 저축');
    const travel = wonOrZero(request.travel, '여행 적립');
    if (travel > saving) throw new ApiError('INVALID_INPUT', '여행 적립은 월 저축보다 클 수 없습니다');
    if (!store.plans.update((row) => row.memberId === member.id, { saving, travel })) store.plans.append({ memberId: member.id, saving, travel });
    return {};
  }

  return { overview, saveBudgets, saveAsset, deleteAsset, saveGoal, savePlan, saveRecurring: recurring.save, deleteRecurring: recurring.remove };
}
