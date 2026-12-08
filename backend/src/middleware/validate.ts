import type { RequestHandler } from 'express';
import type { ZodTypeAny } from 'zod';

export function validate(schema: ZodTypeAny, target: 'body' | 'query' | 'params' = 'body'): RequestHandler {
  return (req, _res, next) => {
    try {
      const parsed = schema.parse(req[target]);
      if (target === 'body') req.body = parsed;
      else Object.keys(parsed as object).forEach((key) => {
        (req[target] as Record<string, unknown>)[key] = (parsed as Record<string, unknown>)[key];
      });
      next();
    } catch (err) {
      next(err);
    }
  };
}
