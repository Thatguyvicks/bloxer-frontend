import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Gamepad2, MessageCircle, Search, UserMinus, UserPlus, Users, X } from 'lucide-react';
import type { Friend, FriendRequest, ProfileData } from '../lib/types';
import {
  acceptFriendRequest,
  fetchFriendRequests,
  fetchFriends,
  rejectFriendRequest,
  removeFriend,
  searchUsers,
  sendFriendRequest,
} from '../lib/endpoints';
import { toast } from '../store/ui';
import { timeAgo } from '../lib/format';
import { Avatar, Button, Card, EmptyState, Input, PageLoader, Tabs } from '../components/ui';

export default function FriendsPage() {
  const [tab, setTab] = useState<'friends' | 'requests' | 'find'>('friends');
  const [friends, setFriends] = useState<Friend[]>([]);
  const [incoming, setIncoming] = useState<FriendRequest[]>([]);
  const [outgoing, setOutgoing] = useState<FriendRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<ProfileData[]>([]);
  const [searching, setSearching] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const [friendData, requestData] = await Promise.all([fetchFriends(), fetchFriendRequests()]);
      setFriends(friendData.items);
      setIncoming(requestData.incoming);
      setOutgoing(requestData.outgoing);
    } catch (err) {
      toast.error('Could not load friends', err instanceof Error ? err.message : undefined);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void load(); }, []);

  useEffect(() => {
    if (tab !== 'find') return;
    const q = query.trim();
    if (q.length < 2) {
      setResults([]);
      return;
    }
    let cancelled = false;
    const handle = window.setTimeout(() => {
      setSearching(true);
      searchUsers(q)
        .then((data) => !cancelled && setResults(data.items))
        .catch(() => undefined)
        .finally(() => !cancelled && setSearching(false));
    }, 300);
    return () => {
      cancelled = true;
      window.clearTimeout(handle);
    };
  }, [query, tab]);

  const respond = async (request: FriendRequest, accept: boolean) => {
    setBusy(request.id);
    try {
      if (accept) await acceptFriendRequest(request.id);
      else await rejectFriendRequest(request.id);
      setIncoming((items) => items.filter((item) => item.id !== request.id));
      if (accept) toast.success(`You are now friends with ${request.user.displayName}`);
      if (accept) void load();
    } catch (err) {
      toast.error('Could not respond to request', err instanceof Error ? err.message : undefined);
    } finally {
      setBusy(null);
    }
  };

  const remove = async (friend: Friend) => {
    setBusy(friend.id);
    try {
      await removeFriend(friend.id);
      setFriends((items) => items.filter((item) => item.id !== friend.id));
      toast.success('Friend removed');
    } catch (err) {
      toast.error('Could not remove friend', err instanceof Error ? err.message : undefined);
    } finally {
      setBusy(null);
    }
  };

  const invite = async (friend: Friend) => {
    try {
      const url = `${window.location.origin}/discover`;
      if (navigator.share) await navigator.share({ title: 'Join me on Bloxer', url });
      else {
        await navigator.clipboard.writeText(url);
        toast.success('Link copied', `Share it with ${friend.displayName}`);
      }
    } catch {
      /* dismissed */
    }
  };

  if (loading) return <PageLoader label="Loading friends…" />;

  return (
    <div className="mx-auto max-w-4xl px-4 py-4 sm:px-6 sm:py-6 lg:px-8">
      <div className="mb-5">
        <h1 className="page-title">Friends</h1>
        <p className="mt-1 text-sm text-white/45">Connect with other players and jump into games together.</p>
      </div>

      <Tabs
        className="mb-5"
        value={tab}
        onChange={setTab}
        tabs={[
          { value: 'friends', label: 'Friends', count: friends.length },
          { value: 'requests', label: 'Requests', count: incoming.length },
          { value: 'find', label: 'Find players' },
        ]}
      />

      {tab === 'friends' && (
        friends.length ? (
          <div className="grid gap-3 sm:grid-cols-2">
            {friends.map((friend) => (
              <Card key={friend.id} className="flex items-center gap-3 p-3.5">
                <div className="relative">
                  <Avatar src={friend.avatar} name={friend.displayName} size={44} />
                  <span className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full ring-2 ring-ink-850 ${friend.gameTitle ? 'bg-accent' : friend.online ? 'bg-success' : 'bg-white/25'}`} />
                </div>
                <div className="min-w-0 flex-1">
                  <Link to={`/profile/${friend.username}`} className="truncate text-sm font-semibold hover:text-accent-300">{friend.displayName}</Link>
                  <div className="truncate text-xs text-white/45">{friend.gameTitle ? `In game · ${friend.gameTitle}` : friend.online ? 'Online' : friend.lastSeenAt ? `Seen ${timeAgo(friend.lastSeenAt)}` : 'Offline'}</div>
                </div>
                {friend.gameSlug && friend.instanceId ? <Link to={`/play/${friend.gameSlug}?instance=${encodeURIComponent(friend.instanceId)}`}><Button size="sm" variant="secondary" icon={<Gamepad2 className="h-4 w-4" />}>Join</Button></Link> : <Button size="sm" variant="secondary" onClick={() => void invite(friend)} icon={<Gamepad2 className="h-4 w-4" />}>Invite</Button>}
                <Link to={`/messages/${friend.id}`}><Button size="sm" variant="ghost" aria-label={`Message ${friend.displayName}`}><MessageCircle className="h-4 w-4" /></Button></Link>
                <Button size="sm" variant="ghost" loading={busy === friend.id} onClick={() => void remove(friend)} aria-label={`Remove ${friend.displayName}`}>
                  <UserMinus className="h-4 w-4" />
                </Button>
              </Card>
            ))}
          </div>
        ) : (
          <EmptyState icon={<Users className="h-6 w-6" />} title="No friends yet" description="Find players by username and send them a friend request." action={<Button onClick={() => setTab('find')}>Find players</Button>} />
        )
      )}

      {tab === 'requests' && (
        <div className="space-y-5">
          <div>
            <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-white/40">Incoming</h2>
            {incoming.length ? (
              <div className="space-y-2">
                {incoming.map((request) => (
                  <Card key={request.id} className="flex items-center gap-3 p-3.5">
                    <Avatar src={request.user.avatar} name={request.user.displayName} size={40} />
                    <div className="min-w-0 flex-1">
                      <Link to={`/profile/${request.user.username}`} className="text-sm font-semibold hover:text-accent-300">{request.user.displayName}</Link>
                      <div className="text-xs text-white/35">{timeAgo(request.createdAt)}</div>
                    </div>
                    <Button size="sm" variant="success" loading={busy === request.id} onClick={() => void respond(request, true)} icon={<Check className="h-4 w-4" />}>Accept</Button>
                    <Button size="sm" variant="ghost" onClick={() => void respond(request, false)} icon={<X className="h-4 w-4" />}>Decline</Button>
                  </Card>
                ))}
              </div>
            ) : (
              <p className="rounded-xl border border-dashed border-white/10 px-4 py-8 text-center text-sm text-white/35">No incoming requests.</p>
            )}
          </div>
          <div>
            <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-white/40">Sent</h2>
            {outgoing.length ? (
              <div className="space-y-2">
                {outgoing.map((request) => (
                  <Card key={request.id} className="flex items-center gap-3 p-3.5">
                    <Avatar src={request.user.avatar} name={request.user.displayName} size={40} />
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold">{request.user.displayName}</div>
                      <div className="text-xs text-white/35">Request sent {timeAgo(request.createdAt)}</div>
                    </div>
                    <span className="text-xs text-white/35">Pending</span>
                  </Card>
                ))}
              </div>
            ) : (
              <p className="rounded-xl border border-dashed border-white/10 px-4 py-8 text-center text-sm text-white/35">You have not sent any requests.</p>
            )}
          </div>
        </div>
      )}

      {tab === 'find' && (
        <div>
          <div className="relative mb-4">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-white/30" />
            <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search by username or display name…" className="h-11 pl-10" autoFocus />
          </div>
          {searching && <p className="text-sm text-white/35">Searching…</p>}
          {!searching && query.trim().length >= 2 && results.length === 0 && (
            <p className="rounded-xl border border-dashed border-white/10 px-4 py-8 text-center text-sm text-white/35">No players found for “{query.trim()}”.</p>
          )}
          <div className="space-y-2">
            {results.map((player) => (
              <Card key={player.id} className="flex items-center gap-3 p-3.5">
                <Avatar src={player.avatar} name={player.displayName} size={42} />
                <div className="min-w-0 flex-1">
                  <Link to={`/profile/${player.username}`} className="text-sm font-semibold hover:text-accent-300">{player.displayName}</Link>
                  <div className="truncate text-xs text-white/35">@{player.username} · {player.followers} followers</div>
                </div>
                <Button size="sm" variant="secondary" onClick={() => void sendFriendRequest(player.id).then(() => { toast.success('Friend request sent'); setResults((items) => items.filter((item) => item.id !== player.id)); }).catch((err: Error) => toast.error('Could not send request', err.message))} icon={<UserPlus className="h-4 w-4" />}>
                  Add
                </Button>
              </Card>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
