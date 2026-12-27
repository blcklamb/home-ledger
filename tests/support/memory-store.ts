import type { Store, Table } from '../../server/store.ts';

function table<T extends object>(rows: T[] = []): Table<T> {
  return {
    all: () => rows.map((row) => ({ ...row })),
    append: (row) => { rows.push({ ...row }); },
    update: (matches, patch) => {
      const row = rows.find(matches);
      if (!row) return false;
      Object.assign(row, patch);
      return true;
    },
    remove: (matches) => {
      const kept = rows.filter((row) => !matches(row));
      const removed = rows.length - kept.length;
      rows.splice(0, rows.length, ...kept);
      return removed;
    },
  };
}

export function memoryStore(): Store {
  return {
    members: table([
      { id: 'owner', role: 'owner', email: 'owner@example.com', sub: '' },
      { id: 'partner', role: 'partner', email: 'partner@example.com', sub: '' },
    ]),
    tokens: table(), transactions: table(), personalTotals: table(), requests: table(),
    budgets: table(), assets: table(), goals: table(), plans: table(), recurring: table(),
  };
}
