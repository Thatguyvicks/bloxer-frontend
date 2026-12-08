import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, CheckCheck, Inbox } from 'lucide-react';
import type { NotificationItem } from '../lib/types';
import { fetchNotifications, markAllNotificationsRead, markNotificationRead } from '../lib/endpoints';
import { useUiStore, toast } from '../store/ui';
import { timeAgo } from '../lib/format';
import { Button, EmptyState, PageLoader } from '../components/ui';

const toneForType: Record<string, string> = {
  follower: 'bg-accent/15 text-accent-300',
  game_like: 'bg-pink-500/15 text-pink-300',
  game_comment: 'bg-aqua/15 text-cyan-300',
  publication: 'bg-success/15 text-emerald-300',
  earnings: 'bg-gold/15 text-amber-300',
  purchase: 'bg-gold/15 text-amber-300',
  friend_request: 'bg-accent/15 text-accent-300',
  friend_accept: 'bg-success/15 text-emerald-300',
  game_invite: 'bg-aqua/15 text-cyan-300',
  announcement: 'bg-white/10 text-white/70',
  moderation: 'bg-danger/15 text-red-300',
};

export default function NotificationsPage() {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unread, setUnread] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const setNotificationCount = useUiStore((state) => state.setNotificationCount);

  const load = (nextPage = page) => {
    setLoading(true);
    fetchNotifications(nextPage)
      .then((data) => {
        setItems(data.items);
        setUnread(data.unread);
        setTotalPages(data.totalPages);
        setPage(data.page);
        setNotificationCount(data.unread);
      })
      .catch((err: Error) => toast.error('Could not load notifications', err.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(1); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);

  const markRead = async (item: NotificationItem) => {
    if (item.read) return;
    setItems((current) => current.map((entry) => (entry.id === item.id ? { ...entry, read: true } : entry)));
    setUnread((value) => Math.max(0, value - 1));
    setNotificationCount(Math.max(0, unread - 1));
    try {
      await markNotificationRead(item.id);
    } catch {
      /* non-critical */
    }
  };

  const markAll = async () => {
    try {
      await markAllNotificationsRead();
      setItems((current) => current.map((entry) => ({ ...entry, read: true })));
      setUnread(0);
      setNotificationCount(0);
      toast.success('All notifications marked as read');
    } catch (err) {
      toast.error('Could not update notifications', err instanceof Error ? err.message : undefined);
    }
  };

  if (loading && items.length === 0) return <PageLoader label="Loading notifications…" />;

  return (
    <div className="mx-auto max-w-3xl px-4 py-5 sm:px-6 lg:px-8">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Notifications</h1>
          <p className="mt-1 text-sm text-white/45">{unread > 0 ? `${unread} unread update${unread === 1 ? '' : 's'}` : 'You are all caught up.'}</p>
        </div>
        {unread > 0 && (
          <Button variant="secondary" size="sm" onClick={() => void markAll()} icon={<CheckCheck className="h-4 w-4" />}>
            Mark all read
          </Button>
        )}
      </div>

      {items.length === 0 ? (
        <EmptyState icon={<Bell className="h-6 w-6" />} title="No notifications yet" description="Friend requests, game invites, purchases and creator updates will appear here." />
      ) : (
        <div className="space-y-2">
          {items.map((item) => {
            const content = (
              <>
                <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${toneForType[item.type] ?? 'bg-white/10 text-white/60'}`}>
                  <Inbox className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className={`truncate text-sm ${item.read ? 'text-white/60' : 'font-semibold text-white'}`}>{item.title}</span>
                    {!item.read && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />}
                  </div>
                  {item.message && <p className="mt-0.5 text-sm text-white/45">{item.message}</p>}
                  <div className="mt-1 text-xs text-white/30">{timeAgo(item.createdAt)}</div>
                </div>
              </>
            );
            return item.link ? (
              <Link
                key={item.id}
                to={item.link}
                onClick={() => void markRead(item)}
                className={`flex items-start gap-3 rounded-xl border px-4 py-3.5 transition hover:border-white/[0.12] ${item.read ? 'border-white/[0.05] bg-white/[0.015]' : 'border-accent/20 bg-accent/[0.05]'}`}
              >
                {content}
              </Link>
            ) : (
              <button key={item.id} onClick={() => void markRead(item)} className={`flex w-full items-start gap-3 rounded-xl border px-4 py-3.5 text-left ${item.read ? 'border-white/[0.05] bg-white/[0.015]' : 'border-accent/20 bg-accent/[0.05]'}`}>
                {content}
              </button>
            );
          })}
        </div>
      )}

      {totalPages > 1 && (
        <div className="mt-6 flex items-center justify-center gap-3">
          <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => load(page - 1)}>Previous</Button>
          <span className="text-sm text-white/40">Page {page} of {totalPages}</span>
          <Button variant="secondary" size="sm" disabled={page >= totalPages} onClick={() => load(page + 1)}>Next</Button>
        </div>
      )}
    </div>
  );
}
