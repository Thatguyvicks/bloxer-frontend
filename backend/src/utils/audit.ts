import type { Request } from 'express';
import { AuditLog } from '../models/Social.js';

export async function audit(
  req: Request,
  action: string,
  targetType: string,
  targetId?: string,
  metadata?: Record<string, unknown>,
): Promise<void> {
  try {
    await AuditLog.create({
      actorId: req.user?._id,
      action,
      targetType,
      targetId,
      metadata,
      ip: req.ip,
      userAgent: req.headers['user-agent']?.slice(0, 400),
    });
  } catch (err) {
    console.error('[bloxer] Failed to write audit log', (err as Error).message);
  }
}
