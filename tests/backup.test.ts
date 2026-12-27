import { describe, expect, it } from 'vitest';
import { backupMonthly } from '../server/backup.ts';

function drive() {
  const saved = new Map<string, string>();
  const copies: string[] = [];
  let broken = false;
  const run = (today: string) => backupMonthly({
    today, get: (key) => saved.get(key) ?? null, set: (key, value) => { saved.set(key, value); },
    copy: (name) => { if (broken) throw new Error('드라이브 용량 부족'); copies.push(name); },
  });
  return { copies, run, setBroken: (value: boolean) => { broken = value; } };
}

describe('월 백업', () => {
  it('달마다 처음 한 번만 날짜를 붙인 사본을 만든다', () => {
    const { copies, run } = drive();
    for (const day of ['2027-01-03', '2027-01-03', '2027-01-31', '2027-02-01']) run(day);
    expect(copies).toEqual(['집 마련 가계부 백업 2027-01-03', '집 마련 가계부 백업 2027-02-01']);
  });
  it('실패하면 같은 날에는 되풀이하지 않고 다음 날 다시 시도한다', () => {
    const { copies, run, setBroken } = drive();
    setBroken(true);
    expect(() => run('2027-01-03')).toThrow('드라이브 용량 부족');
    setBroken(false);
    run('2027-01-03');
    expect(copies).toEqual([]);
    run('2027-01-04');
    expect(copies).toEqual(['집 마련 가계부 백업 2027-01-04']);
  });
});
