import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { ZodError } from 'zod';

export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(status: number, message: string, code = 'error', details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }

  static badRequest(message: string, details?: unknown) {
    return new ApiError(400, message, 'bad_request', details);
  }
  static unauthorized(message = 'Authentication required') {
    return new ApiError(401, message, 'unauthorized');
  }
  static forbidden(message = 'You do not have permission to do that') {
    return new ApiError(403, message, 'forbidden');
  }
  static notFound(message = 'Resource not found') {
    return new ApiError(404, message, 'not_found');
  }
  static conflict(message = 'Resource already exists', details?: unknown) {
    return new ApiError(409, message, 'conflict', details);
  }
  static tooMany(message = 'Too many requests') {
    return new ApiError(429, message, 'rate_limited');
  }
  static unavailable(message = 'Service temporarily unavailable') {
    return new ApiError(503, message, 'unavailable');
  }
}

export const asyncHandler =
  <T extends Request = Request>(fn: (req: T, res: Response, next: NextFunction) => Promise<unknown>): RequestHandler =>
  (req, res, next) => {
    Promise.resolve(fn(req as T, res, next)).catch(next);
  };

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof ApiError) {
    res.status(err.status).json({ error: err.message, code: err.code, details: err.details });
    return;
  }
  if (err instanceof ZodError) {
    res.status(400).json({
      error: 'Validation failed',
      code: 'validation_error',
      details: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    });
    return;
  }
  if (err && typeof err === 'object' && 'code' in err && (err as { code: number }).code === 11000) {
    res.status(409).json({ error: 'That action conflicts with existing data', code: 'duplicate' });
    return;
  }
  const e = err as Error;
  console.error('[bloxer] Unhandled error:', e?.stack || e);
  res.status(500).json({
    error: 'Something went wrong on our side',
    code: 'internal_error',
    ...(process.env.NODE_ENV === 'development' ? { detail: e?.message } : {}),
  });
}

export function notFoundHandler(_req: Request, res: Response): void {
  res.status(404).json({ error: 'Route not found', code: 'not_found' });
}
