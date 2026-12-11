import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { DEFAULT_AVATAR_CONFIG, type GameCardDTO } from '@bloxer/shared';
import { Calendar, Check, Flag, Gamepad2, MessageCircle, Pencil, UserPlus, UserMinus, Users, Wallet, Shield } from 'lucide-react';
import type { ProfileData } from '../lib/types';
import { fetchProfile, followUser, reportUser, sendFriendRequest, unfollowUser, updateProfile, uploadAsset } from '../lib/endpoints';
import { useAuthStore } from '../store/auth';
import { toast } from '../store/ui';
import { assetUrl } from '../lib/session';
import { formatDate, formatNumber } from '../lib/format';
import { GameCard } from '../components/GameCard';
import { AvatarPreview } from '../avatar/AvatarPreview';
import { Avatar, Badge, Button, Card, EmptyState, Field, Input, Modal, PageLoader, Textarea } from '../components/ui';

export default function ProfilePage() {
  const { username = '' } = useParams();
  const navigate = useNavigate();
  const me = useAuthStore((state) => state.user);
  const patchUser = useAuthStore((state) => state.patchUser);
  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState<'inappropriate' | 'copyright' | 'scam' | 'harassment' | 'broken' | 'other'>('harassment');
  const [reportDescription, setReportDescription] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [bio, setBio] = useState('');
  const [newUsername, setNewUsername] = useState('');
  const [avatar, setAvatar] = useState('');
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  const load = () => {
    setLoading(true);
    setError(null);
    let active = true;
    fetchProfile(username)
      .then((data) => {
        if (!active) return;
        const safeData: ProfileData = {
          ...data,
          username: data.username || username,
          displayName: data.displayName || data.username || username || 'Bloxer player',
          bio: data.bio || '',
          badges: Array.isArray(data.badges) ? data.badges : [],
          games: Array.isArray(data.games) ? data.games : [],
          followers: Number.isFinite(data.followers) ? data.followers : 0,
          following: Number.isFinite(data.following) ? data.following : 0,
          creatorStats: data.creatorStats ?? { games: 0, totalVisits: 0, totalLikes: 0, followers: 0 },
        };
        setProfile(safeData);
        setDisplayName(safeData.displayName);
        setBio(safeData.bio);
        setNewUsername(safeData.username);
        setAvatar(safeData.avatar ?? '');
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : 'Could not load this profile. Please try again.');
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  };

  useEffect(() => load(), [username]);

  if (loading) return <PageLoader label="Loading profile…" />;
  if (error || !profile) {
    return (
      <div className="p-6">
        <EmptyState
          icon={<Users className="h-6 w-6" />}
          title={error ? 'Could not load profile' : 'Profile not found'}
          description={error ?? 'This account may no longer exist.'}
          action={<div className="flex flex-wrap justify-center gap-2"><Button variant="secondary" onClick={() => void load()}>Try again</Button><Button onClick={() => navigate('/discover')}>Discover games</Button></div>}
        />
      </div>
    );
  }

  const isSelf = profile.isSelf || me?.username === profile.username;

  const follow = async () => {
    setBusy('follow');
    try {
      if (profile.isFollowing) {
        const result = await unfollowUser(profile.id);
        setProfile({ ...profile, isFollowing: result.following, followers: result.followers });
      } else {
        const result = await followUser(profile.id);
        setProfile({ ...profile, isFollowing: result.following, followers: result.followers });
      }
    } catch (err) {
      toast.error('Could not update follow', err instanceof Error ? err.message : undefined);
    } finally {
      setBusy(null);
    }
  };

  const submitReport = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!profile) return;
    setBusy('report');
    try {
      await reportUser(profile.id, reportReason, reportDescription);
      setReportOpen(false);
      setReportDescription('');
      toast.success('Report submitted', 'Our moderation team will review it.');
    } catch (err) {
      toast.error('Could not submit report', err instanceof Error ? err.message : undefined);
    } finally { setBusy(null); }
  };

  const addFriend = async () => {
    setBusy('friend');
    try {
      await sendFriendRequest(profile.id);
      toast.success('Friend request sent');
    } catch (err) {
      toast.error('Could not send request', err instanceof Error ? err.message : undefined);
    } finally {
      setBusy(null);
    }
  };

  const uploadAvatar = async (file: File) => {
    setUploading(true);
    try {
      const result = await uploadAsset(file, { name: `${profile.username}-avatar`, assetType: 'thumbnail', category: 'Avatars' });
      setAvatar(result.url);
    } catch (err) {
      toast.error('Could not upload avatar', err instanceof Error ? err.message : undefined);
    } finally {
      setUploading(false);
    }
  };

  const saveProfile = async () => {
    setSaving(true);
    try {
      const result = (await updateProfile({ displayName: displayName.trim(), bio: bio.trim(), avatar, username: newUsername.trim().toLowerCase() })) as {
        username: string;
        displayName: string;
        bio: string;
        avatar: string;
      };
      patchUser({ username: result.username, displayName: result.displayName, bio: result.bio, avatar: result.avatar });
      setEditOpen(false);
      toast.success('Profile updated');
      if (result.username !== profile.username) navigate(`/profile/${result.username}`, { replace: true });
      else load();
    } catch (err) {
      toast.error('Could not save profile', err instanceof Error ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const games: GameCardDTO[] = (Array.isArray(profile.games) ? profile.games : [])
    .filter((game) => Boolean(game && game.id && game.slug))
    .map((game) => ({
      ...game,
      title: game.title || 'Untitled game',
      description: game.description || '',
      category: game.category || 'Adventure',
      activePlayers: Number.isFinite(game.activePlayers) ? game.activePlayers : 0,
      totalVisits: Number.isFinite(game.totalVisits) ? game.totalVisits : 0,
      likes: Number.isFinite(game.likes) ? game.likes : 0,
      favorites: Number.isFinite(game.favorites) ? game.favorites! : 0,
      averageRating: Number.isFinite(game.averageRating) ? game.averageRating : 0,
      ratingCount: Number.isFinite(game.ratingCount) ? game.ratingCount : 0,
      maxPlayers: Number.isFinite(game.maxPlayers) ? game.maxPlayers : 1,
      createdAt: game.createdAt || profile.createdAt || new Date(0).toISOString(),
      creator: {
        id: game.creator?.id || profile.id,
        username: game.creator?.username || game.creatorUsername || profile.username,
        displayName: game.creator?.displayName || profile.displayName || profile.username,
        ...(game.creator?.avatar || profile.avatar ? { avatar: game.creator?.avatar || profile.avatar } : {}),
      },
    }));

  return (
    <div>
      <div className="relative h-36 overflow-hidden bg-gradient-to-r from-accent-800 via-accent-900 to-ink-900 sm:h-48">
        <div className="absolute -right-10 -top-10 h-52 w-52 rounded-full bg-accent/15 blur-3xl" />
        <div className="absolute left-1/3 top-0 h-40 w-40 rounded-full bg-accent/10 blur-3xl" />
        <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/20 to-transparent" />
      </div>
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="-mt-12 flex flex-col gap-4 sm:-mt-14 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex items-end gap-4">
            <Avatar src={profile.avatar} name={profile.displayName} size={96} className="ring-4 ring-ink-950" />
            <div className="pb-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="page-title">{profile.displayName}</h1>
                {profile.role !== 'player' && <Badge tone="accent">{profile.role}</Badge>}
                {profile.badges?.includes('founder') && <Badge tone="warning">Founder</Badge>}
              </div>
              <p className="text-sm text-white/45">@{profile.username}</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 pb-1">
            {isSelf ? (
              <Button variant="secondary" onClick={() => setEditOpen(true)} icon={<Pencil className="h-4 w-4" />}>
                Edit profile
              </Button>
            ) : (
              <>
                <Button variant={profile.isFollowing ? 'secondary' : 'primary'} loading={busy === 'follow'} onClick={() => void follow()} icon={profile.isFollowing ? <UserMinus className="h-4 w-4" /> : <UserPlus className="h-4 w-4" />}>
                  {profile.isFollowing ? 'Unfollow' : 'Follow'}
                </Button>
                {!profile.isFriend && (
                  <Button variant="secondary" loading={busy === 'friend'} onClick={() => void addFriend()} icon={<UserPlus className="h-4 w-4" />}>
                    Add friend
                  </Button>
                )}
                {profile.isFriend && <Button variant="secondary" onClick={() => navigate(`/messages/${profile.id}`)} icon={<MessageCircle className="h-4 w-4" />}>Message</Button>}
                <Button variant="ghost" onClick={() => setReportOpen(true)} icon={<Flag className="h-4 w-4" />}>Report</Button>
              </>
            )}
          </div>
        </div>

        <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_300px]">
          <div className="min-w-0">
            <Card>
              <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-white/40">About</h2>
              <p className="whitespace-pre-wrap text-sm leading-relaxed text-white/65">
                {profile.bio || (isSelf ? 'Add a bio so players can get to know you.' : 'This player has not added a bio yet.')}
              </p>
              <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm text-white/40">
                <span className="inline-flex items-center gap-1.5"><Users className="h-4 w-4" /> {formatNumber(profile.followers)} followers</span>
                <span>{formatNumber(profile.following)} following</span>
                <span className="inline-flex items-center gap-1.5"><Calendar className="h-4 w-4" /> Joined {formatDate(profile.createdAt)}</span>
              </div>
            </Card>

            <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
              <ProfileStat label="Followers" value={formatNumber(profile.followers)} />
              <ProfileStat label="Following" value={formatNumber(profile.following)} />
              <ProfileStat label="Games" value={formatNumber(profile.creatorStats?.games ?? 0)} />
              <ProfileStat label="Visits" value={formatNumber(profile.creatorStats?.totalVisits ?? 0)} />
            </div>

            <div className="mt-6">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-lg font-semibold">Games by {profile.displayName}</h2>
                {isSelf && (
                  <Link to="/studio" className="text-sm text-accent-300 hover:text-accent-200">
                    Open Studio
                  </Link>
                )}
              </div>
              {games.length ? (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {games.map((game, index) => (
                    <GameCard key={game.id} game={game} index={index} />
                  ))}
                </div>
              ) : (
                <EmptyState
                  icon={<Gamepad2 className="h-6 w-6" />}
                  title={isSelf ? 'You have not published a game yet' : 'No published games yet'}
                  description={isSelf ? 'Build your first world in the Bloxer Studio.' : 'Check back soon for new creations.'}
                  action={isSelf ? <Link to="/studio"><Button>Create a game</Button></Link> : undefined}
                />
              )}
            </div>
          </div>

          <aside className="space-y-4">
            <Card className="overflow-hidden p-0">
              <AvatarPreview avatar={profile.avatarConfig ?? DEFAULT_AVATAR_CONFIG} className="h-56" />
              <div className="flex items-center justify-between border-t border-white/10 px-4 py-3">
                <div><h3 className="text-sm font-semibold">Bloxer avatar</h3><p className="mt-0.5 text-xs text-white/45">Universal player identity</p></div>
                {isSelf && <Link to="/avatar" className="text-xs font-semibold text-accent hover:underline">Customize</Link>}
              </div>
            </Card>
            <Card>
              <h3 className="text-sm font-semibold uppercase tracking-wide text-white/40">Creator stats</h3>
              <div className="mt-3 grid grid-cols-2 gap-2 text-center">
                <StatBox label="Games" value={formatNumber(profile.creatorStats?.games ?? 0)} />
                <StatBox label="Visits" value={formatNumber(profile.creatorStats?.totalVisits ?? 0)} />
                <StatBox label="Likes" value={formatNumber(profile.creatorStats?.totalLikes ?? 0)} />
                <StatBox label="Followers" value={formatNumber(profile.creatorStats?.followers ?? profile.followers)} />
              </div>
            </Card>
            {isSelf && (
              <Card>
                <h3 className="flex items-center gap-2 text-sm font-semibold"><Wallet className="h-4 w-4 text-gold" /> Account</h3>
                <div className="mt-3 space-y-1 text-sm">
                  <div className="flex justify-between"><span className="text-white/40">Blox balance</span><span className="font-semibold text-gold">{formatNumber(profile.walletBalance ?? me?.walletBalance)}</span></div>
                  <div className="flex justify-between"><span className="text-white/40">Email</span><span className="truncate pl-2 text-white/70">{profile.email ?? me?.email}</span></div>
                  <div className="flex justify-between"><span className="text-white/40">Role</span><span className="capitalize text-white/70">{profile.role}</span></div>
                </div>
                <Link to="/wallet" className="mt-3 block"><Button size="sm" variant="secondary" className="w-full">Manage wallet</Button></Link>
              </Card>
            )}
            <Card className="border-white/[0.05] bg-white/[0.02]">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-white/60"><Shield className="h-4 w-4" /> Community rules</h3>
              <p className="mt-2 text-xs leading-relaxed text-white/35">
                Treat everyone with respect. Report content that breaks the rules. Creators are responsible for their games and assets.
              </p>
            </Card>
          </aside>
        </div>
      </div>

      <Modal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        title="Edit profile"
        footer={
          <>
            <Button variant="ghost" onClick={() => setEditOpen(false)}>Cancel</Button>
            <Button loading={saving} onClick={() => void saveProfile()} icon={<Check className="h-4 w-4" />}>Save</Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="flex items-center gap-4">
            <Avatar src={avatar} name={displayName} size={64} />
            <div>
              <label className="cursor-pointer">
                <span className="text-sm font-medium text-accent-300 hover:text-accent-200">{uploading ? 'Uploading…' : 'Change avatar'}</span>
                <input type="file" accept="image/*" className="hidden" disabled={uploading} onChange={(event) => { const file = event.target.files?.[0]; if (file) void uploadAvatar(file); }} />
              </label>
              {avatar && <button onClick={() => setAvatar('')} className="ml-3 text-xs text-white/35 hover:text-white">Remove</button>}
              <p className="mt-1 text-xs text-white/35">PNG, JPG or WebP up to 5MB.</p>
            </div>
          </div>
          <Field label="Username"><Input value={newUsername} onChange={(event) => setNewUsername(event.target.value.replace(/[^a-zA-Z0-9_]/g, '').slice(0, 20))} /></Field>
          <Field label="Display name"><Input value={displayName} onChange={(event) => setDisplayName(event.target.value.slice(0, 40))} /></Field>
          <Field label="Bio" hint={`${bio.length}/160`}><Textarea value={bio} onChange={(event) => setBio(event.target.value.slice(0, 160))} /></Field>
          <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2 text-xs text-white/35">
            Your profile picture and display name are visible to everyone. Email is never public.
          </div>
        </div>
      </Modal>

      <Modal open={reportOpen} onClose={() => setReportOpen(false)} title={`Report ${profile.displayName}`} description="Reports go to Bloxer moderation for review." size="sm">
        <form onSubmit={(event) => void submitReport(event)} className="space-y-4">
          <label className="block text-sm text-white/70">Reason<select value={reportReason} onChange={(event) => setReportReason(event.target.value as typeof reportReason)} className="input mt-1.5 w-full"><option value="harassment">Harassment</option><option value="inappropriate">Inappropriate content</option><option value="scam">Scam</option><option value="copyright">Copyright</option><option value="other">Other</option></select></label>
          <Textarea value={reportDescription} onChange={(event) => setReportDescription(event.target.value.slice(0, 1000))} placeholder="Add context for the moderators (optional)" className="min-h-[110px]" />
          <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={() => setReportOpen(false)}>Cancel</Button><Button type="submit" variant="danger" loading={busy === 'report'}>Submit report</Button></div>
        </form>
      </Modal>
    </div>
  );
}

function StatBox({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-white/[0.03] py-2.5">
      <div className="text-base font-semibold">{value}</div>
      <div className="text-[11px] text-white/35">{label}</div>
    </div>
  );
}

function ProfileStat({ label, value }: { label: string; value: string }) {
  return <Card className="px-3 py-2.5"><div className="text-lg font-bold tracking-tight">{value}</div><div className="mt-0.5 text-[11px] text-white/45">{label}</div></Card>;
}
