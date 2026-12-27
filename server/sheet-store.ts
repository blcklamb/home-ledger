import type { Store, Table } from './store.ts';
import { decodeRow, encodeRow } from './sheet-codec.ts';

type Columns<T> = { [K in keyof T]: string };
type Definitions = { [K in keyof Store]: { tab: string; columns: Store[K] extends Table<infer T> ? Columns<T> : never } };

export const TABS: Definitions = {
  members: { tab: '구성원', columns: { id: 'ID', role: '권한', email: '이메일', sub: '구글 식별자' } },
  tokens: {
    tab: '토큰',
    columns: {
      id: 'ID', hash: '해시', memberId: '구성원', kind: '종류', label: '이름',
      createdAt: '발급', expiresAt: '만료', revokedAt: '폐기',
    },
  },
  transactions: {
    tab: '거래',
    columns: {
      id: 'ID', date: '날짜', amount: '금액', category: '분류', scope: '공동/개인',
      memberId: '작성자', merchant: '가맹점', memo: '메모', source: '입력 경로',
    },
  },
  personalTotals: { tab: '개인합계', columns: { month: '월', memberId: '구성원', total: '합계' } },
  requests: { tab: '처리요청', columns: { id: 'ID' } },
  budgets: { tab: '예산', columns: { memberId: '구성원', key: '항목', amount: '월 예산' } },
  assets: {
    tab: '자산',
    columns: { id: 'ID', memberId: '구성원', name: '이름', purpose: '용도', month: '월', balance: '잔액' },
  },
  goals: { tab: '목표', columns: { id: 'ID', target: '목표액', deadline: '기한' } },
  plans: { tab: '저축계획', columns: { memberId: '구성원', saving: '월 저축', travel: '여행 적립' } },
  recurring: {
    tab: '고정지출',
    columns: {
      id: 'ID', memberId: '구성원', name: '이름', amount: '금액', category: '분류',
      scope: '공동/개인', day: '결제일', nextMonth: '다음 등록 월',
    },
  },
};

function sheetTable<T extends object>(
  book: GoogleAppsScript.Spreadsheet.Spreadsheet, tab: string, columns: Columns<T>,
): Table<T> {
  const read = () => {
    const sheet = book.getSheetByName(tab) ?? createTab(book, tab, columns);
    const [headers = [], ...rows] = sheet.getDataRange().getValues();
    return { sheet, headers, rows };
  };
  const keysByColumn = (headers: unknown[]) => headers.map((header) => {
    const key = (Object.keys(columns) as (keyof T)[]).find((candidate) => columns[candidate] === header);
    if (!key) throw new Error(`'${tab}' 탭에 알 수 없는 열 '${String(header)}'이 있습니다`);
    return key;
  });
  return {
    all: () => {
      const { headers, rows } = read();
      return rows.map((row) => decodeRow<T>(headers, row, columns));
    },
    append: (row) => {
      const { sheet, headers, rows } = read();
      sheet.getRange(rows.length + 2, 1, 1, headers.length).setValues([encodeRow(keysByColumn(headers), row)]);
    },
    update: (matches, patch) => {
      const { sheet, headers, rows } = read();
      const decoded = rows.map((row) => decodeRow<T>(headers, row, columns));
      const index = decoded.findIndex(matches);
      const current = decoded[index];
      if (!current) return false;
      sheet.getRange(index + 2, 1, 1, headers.length)
        .setValues([encodeRow(keysByColumn(headers), { ...current, ...patch })]);
      return true;
    },
    remove: (matches) => {
      const { sheet, headers, rows } = read();
      const targets = rows.flatMap((row, index) => (matches(decodeRow<T>(headers, row, columns)) ? [index + 2] : []));
      // 아래부터 지워야 남은 행의 번호가 밀리지 않는다.
      for (const position of targets.reverse()) sheet.deleteRow(position);
      return targets.length;
    },
  };
}

export function sheetStore(book: GoogleAppsScript.Spreadsheet.Spreadsheet): Store {
  return {
    members: sheetTable(book, TABS.members.tab, TABS.members.columns),
    tokens: sheetTable(book, TABS.tokens.tab, TABS.tokens.columns),
    transactions: sheetTable(book, TABS.transactions.tab, TABS.transactions.columns),
    personalTotals: sheetTable(book, TABS.personalTotals.tab, TABS.personalTotals.columns),
    requests: sheetTable(book, TABS.requests.tab, TABS.requests.columns),
    budgets: sheetTable(book, TABS.budgets.tab, TABS.budgets.columns),
    assets: sheetTable(book, TABS.assets.tab, TABS.assets.columns),
    goals: sheetTable(book, TABS.goals.tab, TABS.goals.columns),
    plans: sheetTable(book, TABS.plans.tab, TABS.plans.columns),
    recurring: sheetTable(book, TABS.recurring.tab, TABS.recurring.columns),
  };
}

function createTab(book: GoogleAppsScript.Spreadsheet.Spreadsheet, tab: string, columns: Record<string, string>) {
  const headers = Object.values(columns);
  const sheet = book.insertSheet(tab, book.getNumSheets());
  sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
  sheet.setFrozenRows(1);
  return sheet;
}

export function createTabs(book: GoogleAppsScript.Spreadsheet.Spreadsheet): void {
  for (const { tab, columns } of Object.values(TABS)) {
    if (!book.getSheetByName(tab)) createTab(book, tab, columns);
  }
}
