import jwt, { type JwtPayload, type SignOptions } from 'jsonwebtoken';
import { getEnv } from '../config/env.js';
import type { Role } from '@bloxer/shared';

export interface AccessClaims extends JwtPayload {
  sub: string;
  role: Role;
  username: string;
  typ: 'access';
}

export interface RefreshClaims extends JwtPayload {
  sub: string;
  sid: string;
  typ: 'refresh';
}

export interface InstanceClaims extends JwtPayload {
  sub: string;
  gameId: string;
  instanceId: string;
  username: string;
  role: Role;
  typ: 'instance';
}

export const ACCESS_TTL = '20m';
export const REFRESH_TTL = '30d';

export function signAccessToken(payload: { sub: string; role: Role; username: string }): string {
  return jwt.sign({ ...payload, typ: 'access' }, getEnv().JWT_SECRET, { expiresIn: ACCESS_TTL } as SignOptions);
}

export function signRefreshToken(payload: { sub: string; sid: string }): string {
  return jwt.sign({ ...payload, typ: 'refresh' }, getEnv().JWT_REFRESH_SECRET, {
    expiresIn: REFRESH_TTL,
  } as SignOptions);
}

export function signInstanceToken(payload: {
  sub: string;
  gameId: string;
  instanceId: string;
  username: string;
  role: Role;
}): string {
  return jwt.sign({ ...payload, typ: 'instance' }, getEnv().JWT_SECRET, { expiresIn: '6h' } as SignOptions);
}

export function verifyAccessToken(token: string): AccessClaims {
  const claims = jwt.verify(token, getEnv().JWT_SECRET) as AccessClaims;
  if (claims.typ !== 'access') throw new Error('Invalid token type');
  return claims;
}

export function verifyRefreshToken(token: string): RefreshClaims {
  const claims = jwt.verify(token, getEnv().JWT_REFRESH_SECRET) as RefreshClaims;
  if (claims.typ !== 'refresh') throw new Error('Invalid token type');
  return claims;
}

export function verifyInstanceToken(token: string): InstanceClaims {
  const claims = jwt.verify(token, getEnv().JWT_SECRET) as InstanceClaims;
  if (claims.typ !== 'instance') throw new Error('Invalid token type');
  return claims;
}
