import { createHash, randomUUID } from 'node:crypto';
import { createApi } from '../../server/api.ts';
import type { GoogleClaims } from '../../server/auth.ts';
import { memoryStore } from './memory-store.ts';

export const CLIENT_ID = 'ledger.apps.googleusercontent.com';

/** 두 사람이 등록된 가계부. 시계는 테스트에서 옮길 수 있다. */
export function ledger(start: string) {
  const clock = { now: new Date(start) };
  const store = memoryStore();
  const claims = (who: string): GoogleClaims => ({
    aud: CLIENT_ID, iss: 'https://accounts.google.com', sub: `sub-${who}`, email: `${who}@example.com`,
    email_verified: 'true', exp: String(clock.now.getTime() / 1000 + 3600),
  });
  const api = createApi({
    store, clientId: CLIENT_ID, now: () => clock.now, randomToken: () => randomUUID() + randomUUID(),
    hash: (value) => createHash('sha256').update(value).digest('hex'), fetchClaims: claims,
  });
  const as = (who: 'owner' | 'partner') => {
    const token = (api(JSON.stringify({ action: 'login', idToken: who })) as any).data.token;
    const call = (action: string, body: object = {}): any => api(JSON.stringify({ action, token, ...body }));
    const add = (body: object) => call('addTransaction', { requestId: randomUUID(), category: '장보기', amount: 1_000, ...body });
    return { call, add, token };
  };
  return { store, clock, as };
}
