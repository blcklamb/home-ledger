export type ErrorCode = 'INVALID_INPUT' | 'LOGIN_DENIED' | 'UNAUTHORIZED' | 'FORBIDDEN' | 'NOT_FOUND';
export type Request = Record<string, unknown>;

export class ApiError extends Error {
  code: ErrorCode;
  constructor(code: ErrorCode, message: string) { super(message); this.code = code; }
}

const MAX_AMOUNT = 1_000_000_000;
/** 자산과 목표는 집값까지 담을 수 있어야 한다. */
const MAX_WEALTH = 100_000_000_000;

export function text(request: Request, key: string, max: number, min = 0): string {
  const value = request[key] ?? '';
  if (typeof value !== 'string') throw new ApiError('INVALID_INPUT', `${key} 값은 문자여야 합니다`);
  const trimmed = value.trim();
  if (trimmed.length < min || trimmed.length > max) throw new ApiError('INVALID_INPUT', `${key} 길이를 확인해 주세요`);
  return trimmed;
}

/** 단축어는 입력한 숫자를 문자로 보낼 수 있어 '12,500원' 같은 표기도 받는다. */
export function spentAmount(value: unknown): number {
  const raw = typeof value === 'string' ? value.trim() : value;
  if (raw === undefined || raw === null || raw === '') {
    throw new ApiError('INVALID_INPUT', '금액이 비어 있습니다. 단축어라면 amount 값에 입력 결과를 연결해 주세요');
  }
  const amount = typeof raw === 'string' && /^(\d+|\d{1,3}(,\d{3})+)원?$/.test(raw)
    ? Number(raw.replace(/[,원]/g, '')) : raw;
  if (typeof amount !== 'number' || !Number.isInteger(amount) || amount <= 0 || amount > MAX_AMOUNT) {
    throw new ApiError('INVALID_INPUT', '금액은 1원 이상의 정수로 입력해 주세요');
  }
  return amount;
}

export function wonOrZero(value: unknown, name: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > MAX_WEALTH) {
    throw new ApiError('INVALID_INPUT', `${name} 금액은 0원 이상의 정수로 입력해 주세요`);
  }
  return value;
}
