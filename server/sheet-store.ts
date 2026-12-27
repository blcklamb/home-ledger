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
};

function sheetTable<T extends object>(
  book: GoogleAppsScript.Spreadsheet.Spreadsheet, tab: string, columns: Columns<T>,
): Table<T> {
  const read = () => {
    const sheet = book.getSheetByName(tab);
    if (!sheet) throw new Error(`'${tab}' 탭이 없습니다. setup을 실행해 주세요`);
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
  };
}

export function sheetStore(book: GoogleAppsScript.Spreadsheet.Spreadsheet): Store {
  return {
    members: sheetTable(book, TABS.members.tab, TABS.members.columns),
    tokens: sheetTable(book, TABS.tokens.tab, TABS.tokens.columns),
    transactions: sheetTable(book, TABS.transactions.tab, TABS.transactions.columns),
    personalTotals: sheetTable(book, TABS.personalTotals.tab, TABS.personalTotals.columns),
    requests: sheetTable(book, TABS.requests.tab, TABS.requests.columns),
  };
}

export function createTabs(book: GoogleAppsScript.Spreadsheet.Spreadsheet): void {
  for (const { tab, columns } of Object.values(TABS)) {
    if (book.getSheetByName(tab)) continue;
    const headers = Object.values(columns);
    const sheet = book.insertSheet(tab);
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
}
