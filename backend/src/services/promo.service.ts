import { randomBytes } from 'node:crypto';
import { User } from '../models/User.js';
import { PromoEvent, PromoInvite } from '../models/Promo.js';
import { creditWallet } from './wallet.service.js';
import { createNotification } from './notifications.service.js';

export async function createInvitePromo(input: {
  title: string; description?: string; goal: number; rewardBlox: number; createdBy: string;
}) {
  const event = await PromoEvent.create({ ...input, task: 'invite', active: true });
  const users = await User.find({ status: 'active' }).select('_id').lean();
  const links = users.map((user) => ({
    eventId: event._id,
    userId: user._id,
    code: randomBytes(9).toString('base64url'),
  }));
  if (links.length) await PromoInvite.insertMany(links, { ordered: false });
  return { event, linksGenerated: links.length };
}

export async function listInvitePromos(clientUrl: string) {
  const events = await PromoEvent.find().sort({ createdAt: -1 }).lean();
  const ids = events.map((event) => event._id);
  const links = await PromoInvite.find({ eventId: { $in: ids } }).populate('userId', 'username displayName').lean();
  const byEvent = new Map<string, typeof links>();
  for (const link of links) {
    const id = String(link.eventId);
    const current = byEvent.get(id) ?? [];
    current.push(link);
    byEvent.set(id, current);
  }
  return events.map((event) => ({
    id: String(event._id), title: event.title, description: event.description,
    goal: event.goal, rewardBlox: event.rewardBlox, active: event.active,
    createdAt: event.createdAt,
    invites: (byEvent.get(String(event._id)) ?? []).map((invite) => {
      const owner = invite.userId as unknown as { _id: { toString(): string }; username?: string; displayName?: string };
      return {
        username: owner?.username ?? 'unknown', displayName: owner?.displayName ?? 'Player',
        progress: invite.referredUserIds.length, rewarded: invite.rewarded,
        link: `${clientUrl.replace(/\/$/, '')}/login?ref=${encodeURIComponent(invite.code)}`,
      };
    }),
  }));
}

export async function recordPromoReferral(code: string | undefined, referredUserId: string) {
  if (!code) return;
  const invite = await PromoInvite.findOne({ code }).select('eventId userId referredUserIds rewarded');
  if (!invite || String(invite.userId) === referredUserId || invite.referredUserIds.some((id) => String(id) === referredUserId)) return;
  const event = await PromoEvent.findOne({ _id: invite.eventId, active: true, startsAt: { $lte: new Date() }, $or: [{ endsAt: null }, { endsAt: { $gt: new Date() } }] }).lean();
  if (!event) return;
  const changed = await PromoInvite.updateOne({ _id: invite._id, referredUserIds: { $ne: referredUserId } }, { $addToSet: { referredUserIds: referredUserId } });
  if (!changed.modifiedCount) return;
  const refreshed = await PromoInvite.findById(invite._id).select('referredUserIds rewarded');
  if (!refreshed || refreshed.rewarded || refreshed.referredUserIds.length < event.goal) return;
  const claim = await PromoInvite.updateOne({ _id: invite._id, rewarded: false }, { $set: { rewarded: true } });
  if (!claim.modifiedCount) return;
  await creditWallet({
    userId: String(invite.userId), amount: event.rewardBlox, type: 'adjustment',
    reference: `promo:${String(event._id)}:${String(invite.userId)}`,
    description: `Promo reward: ${event.title}`,
    metadata: { eventId: String(event._id), task: 'invite', referrals: refreshed.referredUserIds.length },
  });
  await createNotification({
    userId: String(invite.userId), type: 'earnings', title: 'Promo reward earned',
    message: `You earned ${event.rewardBlox} Blox for completing “${event.title}”.`, link: '/wallet',
  });
}
