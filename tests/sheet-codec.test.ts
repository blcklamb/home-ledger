import { describe, expect, it } from 'vitest';
import { decodeRow, encodeRow } from '../server/sheet-codec.ts';

describe('시트 셀 변환', () => {
  it.each(['=IMPORTXML("https://evil.example")', '+82', '-5', '@name', '2026-12-27', '001', "'인용"])(
    '%j을 수식이나 날짜로 바뀌지 않는 문자로 저장한다', (value) => {
      expect(encodeRow(['memo'], { memo: value })).toEqual([`'${value}`]);
    });
  it('숫자는 합계를 낼 수 있도록 숫자로 저장한다', () => {
    expect(encodeRow(['amount'], { amount: 12_500 })).toEqual([12_500]);
  });
  it('제목 순서가 바뀐 시트도 열 이름으로 읽는다', () => {
    expect(decodeRow(['금액', '날짜'], [12_500, '2026-12-27'], { date: '날짜', amount: '금액' }))
      .toEqual({ date: '2026-12-27', amount: 12_500 });
  });
  it('필요한 열이 없으면 잘못 읽지 않고 오류를 낸다', () => {
    expect(() => decodeRow(['금액'], [1], { date: '날짜' })).toThrow('날짜');
  });
});
