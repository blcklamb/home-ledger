/** 구글 계정 없이 화면을 확인하는 로컬 전용 서버. 운영 API와 같은 createApi를 쓰며 배포에 포함되지 않는다. */
import { createHash, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { createApi } from '../../server/api.ts';
import { memoryStore } from './memory-store.ts';

const clientId = 'local';
const api = createApi({
  store: memoryStore(), clientId, now: () => new Date(),
  randomToken: () => randomUUID() + randomUUID(),
  hash: (value) => createHash('sha256').update(value).digest('hex'),
  fetchClaims: (who) => ({
    aud: clientId, iss: 'accounts.google.com', sub: `local-${who}`, email: `${who}@example.com`,
    email_verified: 'true', exp: String(Date.now() / 1000 + 3600),
  }),
});

createServer(async (request, response) => {
  let body = '';
  for await (const chunk of request) body += chunk;
  response.setHeader('Access-Control-Allow-Origin', '*');
  response.setHeader('Content-Type', 'application/json');
  response.end(JSON.stringify(api(body)));
}).listen(8788, '127.0.0.1');
