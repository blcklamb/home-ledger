interface BackupDeps {
  today: string;
  get(key: string): string | null;
  set(key: string, value: string): void;
  copy(name: string): void;
}

/** 달마다 처음 요청이 왔을 때 시트 사본을 만든다. 실패하면 요청마다 느려지지 않게 다음 날 다시 시도한다. */
export function backupMonthly({ today, get, set, copy }: BackupDeps): void {
  const month = today.slice(0, 7);
  if (get('BACKUP_MONTH') === month || get('BACKUP_TRIED') === today) return;
  set('BACKUP_TRIED', today);
  copy(`집 마련 가계부 백업 ${today}`);
  set('BACKUP_MONTH', month);
}
