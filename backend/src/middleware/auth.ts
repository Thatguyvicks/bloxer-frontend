import type { Request, Response, NextFunction } from 'express';
import { verifyAccessToken } from '../utils/jwt.js';
import { User, type UserDocument } from '../models/User.js';
import { ApiError } from '../utils/http.js';
import type { Role } from '@bloxer/shared';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: UserDocument;
      authUserId?: string;
    }
  }
}

async function loadUserFromRequest(req: Request): Promise<UserDocument | null> {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  if (!token) return null;
  let claims;
  try {
    claims = verifyAccessToken(token);
  } catch {
    throw ApiError.unauthorized('Session expired. Please sign in again.');
  }
  const user = await User.findById(claims.sub);
  if (!user) throw ApiError.unauthorized('Account no longer exists');
  if (user.status === 'banned') throw ApiError.forbidden('This account is banned');
  if (user.status === 'suspended') throw ApiError.forbidden('This account is suspended');
  return user;
}

export async function requireAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const user = await loadUserFromRequest(req);
    if (!user) throw ApiError.unauthorized();
    req.user = user;
    req.authUserId = String(user._id);
    next();
  } catch (err) {
    next(err);
  }
}

export async function optionalAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const user = await loadUserFromRequest(req);
    if (user) {
      req.user = user;
      req.authUserId = String(user._id);
    }
  } catch {
    /* public endpoints ignore invalid credentials */
  }
  next();
}

export function requireRole(...roles: Role[]) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      // Role guards are also used without an explicit requireAuth (for example
      // on project publishing and the whole admin router), so authenticate here.
      if (!req.user) {
        const user = await loadUserFromRequest(req);
        if (!user) throw ApiError.unauthorized();
        req.user = user;
        req.authUserId = String(user._id);
      }
      if (!roles.includes(req.user.role)) {
        next(ApiError.forbidden('Your role does not allow this action'));
        return;
      }
      next();
    } catch (err) {
      next(err);
    }
  };
}

export const requireCreator = requireRole('creator', 'administrator');
export const requireModerator = requireRole('moderator', 'administrator');
export const requireAdmin = requireRole('administrator');
