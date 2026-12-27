import type { Transaction } from '../shared/transaction.ts';
import type { AssetSnapshot, Member } from './store.ts';

export function canSeeTransaction(member: Member, row: Transaction): boolean {
  return row.scope === '공동' || row.memberId === member.id;
}

/** 자산마다 가장 최근 달의 잔액만 남긴 뒤, 상대방의 집 자금 외 자산을 뺀다. */
export function visibleAssets(member: Member, snapshots: AssetSnapshot[]): AssetSnapshot[] {
  const latest = new Map<string, AssetSnapshot>();
  for (const row of snapshots) {
    const known = latest.get(row.id);
    if (!known || row.month > known.month) latest.set(row.id, row);
  }
  return [...latest.values()].filter((row) => row.purpose === '집' || row.memberId === member.id);
}
