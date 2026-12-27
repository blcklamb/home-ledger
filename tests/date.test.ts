import { describe, expect, it } from 'vitest';
import { isValidDate, koreanDate } from '../shared/date.ts';

describe('한국 시간 기준 날짜', () => {
  it('말일 23시 59분은 그 달에 속한다', () => {
    expect(koreanDate(new Date('2026-12-31T14:59:59Z'))).toBe('2026-12-31');
  });
  it('1일 0시는 다음 달에 속한다', () => {
    expect(koreanDate(new Date('2026-12-31T15:00:00Z'))).toBe('2027-01-01');
  });
  it('윤년에만 2월 29일을 허용한다', () => {
    expect(isValidDate('2028-02-29')).toBe(true);
    expect(isValidDate('2027-02-29')).toBe(false);
  });
  it.each(['2026-13-01', '2026-1-1', '', '2026-04-31'])('잘못된 날짜 %j를 거부한다', (value) => {
    expect(isValidDate(value)).toBe(false);
  });
});
