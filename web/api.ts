const API_URL: string = import.meta.env.VITE_API_URL ?? '';

export class RequestError extends Error {
  code: string;
  constructor(code: string, message: string) { super(message); this.code = code; }
}

export async function request<T>(action: string, body: object = {}): Promise<T> {
  if (!API_URL) throw new RequestError('NOT_CONFIGURED', 'API 주소가 설정되지 않았습니다. 설정 안내를 확인해 주세요');
  let result: { ok: true; data: T } | { ok: false; error: { code: string; message: string } };
  try {
    // 문자열 본문은 text/plain으로 전송되어 Apps Script가 처리하지 못하는 CORS 사전 요청이 생기지 않는다.
    const response = await fetch(API_URL, { method: 'POST', body: JSON.stringify({ action, ...body }) });
    result = await response.json();
  } catch {
    throw new RequestError('NETWORK', '서버의 응답을 받지 못했습니다. 연결을 확인하고 다시 시도해 주세요');
  }
  if (!result.ok) throw new RequestError(result.error.code, result.error.message);
  return result.data;
}
