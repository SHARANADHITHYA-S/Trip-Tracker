export type ErrorCode =
  | 'VALIDATION_ERROR' | 'UNAUTHENTICATED' | 'FORBIDDEN' | 'NOT_FOUND' | 'CONFLICT'
  | 'DUPLICATE_REQUEST' | 'FINANCIAL_INVARIANT_FAILED' | 'MAINTENANCE' | 'INTERNAL_ERROR';

export class AppError extends Error {
  code: ErrorCode;
  constructor(code: ErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}
export const fail = (code: ErrorCode, message: string): never => { throw new AppError(code, message); };

/** Standard response shape (API v1.1 section 2). */
export async function respond<T>(fn: () => Promise<T>, requestId = crypto.randomUUID()) {
  try {
    return { success: true as const, data: await fn() };
  } catch (e) {
    if (e instanceof AppError) return { success: false as const, error: { code: e.code, message: e.message }, requestId };
    return { success: false as const, error: { code: 'INTERNAL_ERROR' as ErrorCode, message: 'Unexpected error' }, requestId };
  }
}
