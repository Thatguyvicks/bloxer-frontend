import { Notification } from '../models/Social.js';
import { User } from '../models/User.js';
import { notifyUser } from '../sockets/notifications.js';

type NotificationType =
  | 'follower'
  | 'game_like'
  | 'game_comment'
  | 'publication'
  | 'earnings'
  | 'purchase'
  | 'friend_request'
  | 'friend_accept'
  | 'game_invite'
  | 'direct_message'
  | 'announcement'
  | 'moderation';

export async function createNotification(input: {
  userId: string;
  type: NotificationType;
  title: string;
  message?: string;
  link?: string;
}) {
  const user = await User.findById(input.userId).select('notificationPrefs');
  if (!user) return null;
  if (input.type === 'follower' && !user.notificationPrefs.followers) return null;
  if (input.type === 'earnings' && !user.notificationPrefs.earnings) return null;
  if (input.type === 'publication' && !user.notificationPrefs.gameUpdates) return null;

  const notification = await Notification.create({
    userId: input.userId,
    type: input.type,
    title: input.title,
    message: input.message ?? '',
    link: input.link,
  });
  notifyUser(input.userId, 'notification', {
    id: String(notification._id),
    type: notification.type,
    title: notification.title,
    message: notification.message,
    link: notification.link,
    read: false,
    createdAt: notification.createdAt,
  });
  return notification;
}

export async function createManyNotifications(
  userIds: string[],
  input: { type: NotificationType; title: string; message?: string; link?: string },
) {
  await Promise.all(userIds.map((userId) => createNotification({ userId, ...input })));
}
