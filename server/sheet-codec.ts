export type Cell = string | number;

/** 앞에 붙인 작은따옴표는 시트가 값을 수식·날짜로 해석하지 않게 하며, 읽을 때는 나타나지 않는다. */
export function encodeRow<T extends object>(keys: (keyof T)[], row: T): Cell[] {
  return keys.map((key) => {
    const value = row[key];
    if (typeof value === 'number') return value;
    return value ? `'${String(value)}` : '';
  });
}

export function decodeRow<T extends object>(headers: unknown[], values: unknown[], columns: { [K in keyof T]: string }): T {
  const entries = (Object.keys(columns) as (keyof T)[]).map((key) => {
    const index = headers.indexOf(columns[key]);
    if (index < 0) throw new Error(`시트에 '${columns[key]}' 열이 없습니다`);
    return [key, values[index]];
  });
  return Object.fromEntries(entries) as T;
}
