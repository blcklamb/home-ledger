const KOREA_OFFSET_MS = 9 * 60 * 60 * 1000;

/** 기기 시간대와 관계없이 한국 날짜를 YYYY-MM-DD로 돌려준다. */
export function koreanDate(instant: Date): string {
  return new Date(instant.getTime() + KOREA_OFFSET_MS).toISOString().slice(0, 10);
}

export function isValidDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function isValidMonth(value: string): boolean {
  return isValidDate(`${value}-01`);
}
