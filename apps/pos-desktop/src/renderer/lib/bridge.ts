import type { AppError, CashierApi, Result } from '../../shared/contract';

declare global {
  interface Window {
    cashier: CashierApi;
  }
}

export class CashierError extends Error implements AppError {
  readonly status: number;
  readonly code?: string;
  readonly uncertain?: boolean;
  readonly details?: AppError['details'];
  constructor(error: AppError) {
    super(error.message);
    this.status = error.status;
    this.code = error.code;
    this.uncertain = error.uncertain;
    this.details = error.details;
  }
}

/** The answer, or a thrown CashierError. */
export async function call<T>(answer: Promise<Result<T>>): Promise<T> {
  const result = await answer;
  if (!result.ok) throw new CashierError(result.error);
  return result.data;
}

export const messageOf = (err: unknown): string => (err instanceof CashierError ? err.message : 'حدث خطأ غير متوقع');
