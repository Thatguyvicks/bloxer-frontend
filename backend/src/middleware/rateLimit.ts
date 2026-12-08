import rateLimit from 'express-rate-limit';
import { isTest } from '../config/env.js';

const skip = () => isTest();

export const apiLimiter = rateLimit({
  windowMs: 60_000,
  limit: 300,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip,
  message: { error: 'Too many requests. Slow down a little.', code: 'rate_limited' },
});

export const authLimiter = rateLimit({
  windowMs: 60_000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip,
  message: { error: 'Too many authentication attempts.', code: 'rate_limited' },
});

export const paymentLimiter = rateLimit({
  windowMs: 60_000,
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip,
  message: { error: 'Too many payment attempts.', code: 'rate_limited' },
});

export const aiGenerationLimiter = rateLimit({
  windowMs: 60_000,
  limit: 5,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip,
  message: { error: 'AI generation limit reached. Please wait a minute and try again.', code: 'rate_limited' },
});

export const writeLimiter = rateLimit({
  windowMs: 60_000,
  limit: 120,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip,
  message: { error: 'Too many write requests.', code: 'rate_limited' },
});
