import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Calendar,
  Copy,
  Crown,
  Flag,
  Heart,
  Lock,
  Play,
  Share2,
  Shield,
  Star,
  ThumbsUp,
  Users,
  Zap,
} from 'lucide-react';
import type { GameDetail, Review } from '../lib/types';
import {
  createPrivateServer,
  favoriteGame,
  fetchGame,
  fetchReviews,
  likeGame,
  purchaseItem,
  reportGame,
  reviewGame,
  unfavoriteGame,
  unlikeGame,
} from '../lib/endpoints';
import { useAuthStore } from '../store/auth';
import { toast } from '../store/ui';
import { assetUrl, copyText } from '../lib/session';
import { gameThumbnail, generatedThumbnail } from '../lib/thumbnail';
import { formatDate, formatNumber, timeAgo } from '../lib/format';
import {
  Avatar,
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  Modal,
  PageLoader,
  Select,
  StarRating,
  Textarea,
} from '../components/ui';
import { GameRow } from '../components/GameCard';
import { GENRES, getGameplay } from '../player/gameplay';
import { lockGameOrientation } from '../lib/gameOrientation';

const REPORT_REASONS = ['Inappropriate content', 'Scam or misleading', 'Harassment', 'Spam', 'Copyright', 'Other'];

export default function GameDetailPage() {
  const { slug = '' } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const user = useAuthStore((state) => state.user);
  const setBalance = useAuthStore((state) => state.setBalance);
  const [game, setGame] = useState<GameDetail | null>(null);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [buying, setBuying] = useState<string | null>(null);
  const [rating, setRating] = useState(5);
  const [reviewText, setReviewText] = useState('');
  const [reportReason, setReportReason] = useState(REPORT_REASONS[0]);
  const [reportText, setReportText] = useState('');
  const [privateOpen, setPrivateOpen] = useState(false);
  const [privatePlayers, setPrivatePlayers] = useState<'public' | 'private'>('public');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchGame(slug)
      .then((data) => {
        if (cancelled) return;
        setGame(data);
        return fetchReviews(data.id).then((r) => !cancelled && setReviews(r.items));
      })
      .catch((err: Error) => !cancelled && setError(err.message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [slug]);

  if (loading) return <PageLoader label="Loading game…" />;
  if (error || !game) {
    return (
      <div className="p-6">
        <EmptyState
          icon={<Shield className="h-6 w-6" />}
          title="Game not available"
          description={error ?? 'This game may have been unpublished or removed.'}
          action={<Button onClick={() => navigate('/discover')}>Discover games</Button>}
        />
      </div>
    );
  }

  const isOwner = user?.id === game.creator.id;
  const thumbnail = gameThumbnail(game.thumbnail, game.title, game.category);

  const toggleLike = async () => {
    if (!user) return;
    const next = !game.liked;
    setGame({ ...game, liked: next, likes: game.likes + (next ? 1 : -1) });
    try {
      const result = next ? await likeGame(game.id) : await unlikeGame(game.id);
      setGame((current) => (current ? { ...current, liked: result.liked, likes: result.likes } : current));
    } catch (err) {
      setGame(game);
      toast.error('Could not update like', err instanceof Error ? err.message : undefined);
    }
  };

  const toggleFavorite = async () => {
    if (!user) return;
    const next = !game.favorited;
    setGame({ ...game, favorited: next, favorites: game.favorites + (next ? 1 : -1) });
    try {
      const result = next ? await favoriteGame(game.id) : await unfavoriteGame(game.id);
      setGame((current) => (current ? { ...current, favorited: result.favorited, favorites: result.favorites } : current));
    } catch (err) {
      setGame(game);
      toast.error('Could not update favorite', err instanceof Error ? err.message : undefined);
    }
  };

  const share = async () => {
    const url = `${window.location.origin}/game/${game.slug}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: game.title, text: game.description, url });
        return;
      } catch {
        /* fall back to clipboard */
      }
    }
    if (await copyText(url)) toast.success('Link copied');
    else toast.error('Could not copy link');
  };

  const play = (instanceId?: string) => {
    if (window.matchMedia('(pointer: coarse)').matches || window.matchMedia('(max-width: 767px)').matches) {
      void lockGameOrientation();
    }
    const invite = params.get('invite');
    const query = new URLSearchParams();
    if (instanceId) query.set('instance', instanceId);
    if (invite) query.set('invite', invite);
    navigate(`/play/${game.slug}${query.toString() ? `?${query.toString()}` : ''}`);
  };

  const buy = async (itemId: string, price: number) => {
    setBuying(itemId);
    try {
      const result = await purchaseItem(game.id, itemId);
      setBalance(result.balance);
      toast.success('Purchase complete', `${result.item.name} added to your account.`);
      setGame((current) =>
        current ? { ...current, items: current.items.map((item) => (item.id === itemId ? { ...item, owned: true } as typeof item : item)) } : current,
      );
    } catch (err) {
      toast.error('Purchase failed', err instanceof Error ? err.message : `You need ${price} Blox.`);
    } finally {
      setBuying(null);
    }
  };

  const submitReview = async () => {
    setBusy('review');
    try {
      await reviewGame(game.id, rating, reviewText.trim());
      const refreshed = await fetchReviews(game.id);
      setReviews(refreshed.items);
      setReviewOpen(false);
      setReviewText('');
      toast.success('Review submitted');
    } catch (err) {
      toast.error('Could not submit review', err instanceof Error ? err.message : undefined);
    } finally {
      setBusy(null);
    }
  };

  const submitReport = async () => {
    setBusy('report');
    try {
      await reportGame(game.id, reportReason, reportText.trim());
      setReportOpen(false);
      setReportText('');
      toast.success('Report submitted', 'Our moderation team will review it.');
    } catch (err) {
      toast.error('Could not submit report', err instanceof Error ? err.message : undefined);
    } finally {
      setBusy(null);
    }
  };

  const createPrivate = async () => {
    setBusy('private');
    try {
      const result = await createPrivateServer(game.id);
      setPrivateOpen(false);
      const code = result.server.inviteCode;
      if (code && (await copyText(code))) toast.success('Private server created', `Invite code ${code} copied.`);
      play(result.server.instanceId);
    } catch (err) {
      toast.error('Could not create server', err instanceof Error ? err.message : undefined);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div>
      <div className="relative">
        <div className="relative h-56 overflow-hidden sm:h-80 lg:h-[360px]">
          {thumbnail ? (
            <img
              src={thumbnail}
              alt={game.title}
              onError={(event) => {
                const fallback = generatedThumbnail(game.title, game.category);
                if (event.currentTarget.src !== fallback) event.currentTarget.src = fallback;
              }}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="h-full w-full bg-gradient-to-br from-accent-800 to-ink-900" />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-ink-950 via-ink-950/45 to-ink-950/10" />
          <div className="absolute inset-x-0 top-0 flex items-center justify-between p-4">
            <Button variant="secondary" size="sm" onClick={() => navigate(-1)} icon={<ArrowLeft className="h-4 w-4" />}>
              Back
            </Button>
            <div className="flex gap-1.5">
              <Button variant="secondary" size="sm" onClick={() => void share()} icon={<Share2 className="h-4 w-4" />}>
                Share
              </Button>
              <Button variant="secondary" size="sm" onClick={() => setReportOpen(true)} icon={<Flag className="h-4 w-4" />}>
                Report
              </Button>
            </div>
          </div>
        </div>

        <div className="relative mx-auto -mt-20 max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
            <div className="min-w-0">
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <Badge tone="accent">{game.category}</Badge>
                <Badge>{game.ageRating === 'all' ? 'All ages' : game.ageRating}</Badge>
                {game.moderation.status === 'flagged' && <Badge tone="warning">Under review</Badge>}
              </div>
              <h1 className="text-[2rem] font-black leading-[1.05] tracking-[-0.03em] sm:text-5xl">{game.title}</h1>
              <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-white/50">
                <span className="inline-flex items-center gap-1.5">
                  <Users className="h-4 w-4 text-accent-300" /> {formatNumber(game.activePlayers)} playing
                </span>
                <span>{formatNumber(game.totalVisits)} visits</span>
                <span className="inline-flex items-center gap-1">
                  <Star className="h-3.5 w-3.5 fill-gold text-gold" /> {game.averageRating.toFixed(1)} ({formatNumber(game.ratingCount)})
                </span>
                <span className="inline-flex items-center gap-1">
                  <Calendar className="h-3.5 w-3.5" /> {formatDate(game.publishedAt ?? game.createdAt)}
                </span>
              </div>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <Button size="lg" className="w-full sm:w-auto" onClick={() => play()} icon={<Play className="h-5 w-5 fill-white" />}>
                Play
              </Button>
              <Button size="lg" variant="secondary" className="w-full sm:w-auto" onClick={() => setPrivateOpen(true)} icon={<Lock className="h-4 w-4" />}>
                Private server
              </Button>
            </div>
          </div>
        </div>
      </div>

      <div className="mx-auto mt-8 grid max-w-6xl gap-6 px-4 sm:px-6 lg:grid-cols-[1fr_320px] lg:px-8">
        <div className="min-w-0 space-y-6">
          <Card>
            <h2 className="text-lg font-semibold">About this game</h2>
            <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-white/60">{game.description || 'The creator has not added a description yet.'}</p>
            {(() => {
              const config = getGameplay(game.scene, game.category, game.slug);
              const def = GENRES[config.genre];
              return (
                <div className="mt-4 grid gap-3 rounded-md border border-white/[0.07] bg-white/[0.02] p-3.5 sm:grid-cols-2">
                  <div>
                    <div className="mb-1.5 flex items-center gap-2">
                      <Badge tone="accent">{def.label}</Badge>
                      {config.objective.laps ? <Badge>{config.objective.laps} laps</Badge> : null}
                      {config.objective.timeLimit ? <Badge>{Math.round(config.objective.timeLimit / 60)} min</Badge> : null}
                    </div>
                    <p className="text-sm font-semibold text-white/85">{config.objective.label}</p>
                    <p className="mt-0.5 text-xs text-white/45">{def.summary}</p>
                    <p className="mt-1 text-xs text-white/35">Goal: {config.objective.target}{config.objective.kind === 'kills' ? ' eliminations' : config.objective.kind === 'race' ? ' laps' : ''}</p>
                  </div>
                  <div className="grid gap-2 text-xs">
                    <div>
                      <p className="mb-0.5 font-semibold uppercase tracking-wide text-white/35">Desktop controls</p>
                      <ul className="space-y-0.5 text-white/55">{def.desktop.map((line) => <li key={line}>{line}</li>)}</ul>
                    </div>
                    <div>
                      <p className="mb-0.5 font-semibold uppercase tracking-wide text-white/35">Mobile controls</p>
                      <ul className="space-y-0.5 text-white/55">{def.mobile.map((line) => <li key={line}>{line}</li>)}</ul>
                    </div>
                  </div>
                </div>
              );
            })()}
            {game.tags?.length > 0 && (
              <div className="mt-4 flex flex-wrap gap-1.5">
                {game.tags.map((tag) => (
                  <Link key={tag} to={`/discover?q=${encodeURIComponent(tag)}`} className="chip hover:text-white">
                    #{tag}
                  </Link>
                ))}
              </div>
            )}
            <div className="mt-5 flex items-center gap-2 border-t border-white/[0.06] pt-4">
              <Button variant={game.liked ? 'primary' : 'secondary'} size="sm" onClick={() => void toggleLike()} icon={<ThumbsUp className="h-4 w-4" />}>
                {formatNumber(game.likes)}
              </Button>
              <Button variant={game.favorited ? 'primary' : 'secondary'} size="sm" onClick={() => void toggleFavorite()} icon={<Heart className={`h-4 w-4 ${game.favorited ? 'fill-current' : ''}`} />}>
                {formatNumber(game.favorites)}
              </Button>
              {isOwner && (
                <Link to={`/creator`} className="ml-auto text-sm text-accent-300 hover:text-accent-200">
                  Creator dashboard
                </Link>
              )}
            </div>
          </Card>

          {game.servers.length > 0 && (
            <Card>
              <h2 className="mb-3 text-lg font-semibold">Active servers</h2>
              <div className="space-y-2">
                {game.servers.map((server) => (
                  <div key={server.id} className="flex items-center justify-between gap-3 rounded-md border border-white/[0.06] bg-white/[0.02] px-3 py-2.5">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-sm font-medium">
                        {server.isPrivate ? <Lock className="h-3.5 w-3.5 text-gold" /> : <Zap className="h-3.5 w-3.5 text-success" />}
                        {server.name}
                      </div>
                      <div className="text-xs text-white/40">
                        {server.region} · {server.currentPlayers}/{server.maxPlayers} players
                      </div>
                    </div>
                    <Button size="sm" variant="secondary" onClick={() => play(server.instanceId)} disabled={server.currentPlayers >= server.maxPlayers}>
                      Join
                    </Button>
                  </div>
                ))}
              </div>
            </Card>
          )}

          {game.items?.length > 0 && (
            <Card>
              <h2 className="text-lg font-semibold">Game passes & items</h2>
              <p className="mt-1 text-sm text-white/40">Support the creator and unlock extras in-game.</p>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {game.items.filter((item) => item.active).map((item) => {
                  const owned = Boolean((item as typeof item & { owned?: boolean }).owned);
                  return (
                    <div key={item.id} className="flex gap-3 rounded-md border border-white/[0.07] bg-ink-900/50 p-3">
                      {item.image ? (
                        <img src={assetUrl(item.image)} alt="" className="h-16 w-16 shrink-0 rounded-lg object-cover" />
                      ) : (
                        <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-lg bg-accent/15 text-accent-300">
                          <Crown className="h-6 w-6" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 text-sm font-semibold">
                          {item.name} <Badge tone="info">{item.type}</Badge>
                        </div>
                        <p className="mt-0.5 line-clamp-2 text-xs text-white/45">{item.description}</p>
                        <div className="mt-2 flex items-center justify-between">
                          <span className="text-sm font-bold text-gold">{item.price} Blox</span>
                          {owned ? (
                            <Badge tone="success">Owned</Badge>
                          ) : (
                            <Button size="sm" variant="secondary" loading={buying === item.id} onClick={() => void buy(item.id, item.price)}>
                              Buy
                            </Button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>
          )}

          <Card>
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">Reviews</h2>
              {!isOwner && (
                <Button size="sm" variant="secondary" onClick={() => setReviewOpen(true)}>
                  Write a review
                </Button>
              )}
            </div>
            {reviews.length === 0 ? (
              <p className="mt-4 text-sm text-white/40">No reviews yet. Be the first to share what you think.</p>
            ) : (
              <div className="mt-4 space-y-4">
                {reviews.map((review) => (
                  <div key={review.id} className="flex gap-3 border-b border-white/[0.05] pb-4 last:border-0 last:pb-0">
                    <Avatar src={review.user?.avatar} name={review.user?.displayName ?? review.user?.username} size={36} />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link to={`/profile/${review.user?.username ?? ''}`} className="text-sm font-semibold hover:text-accent-300">
                          {review.user?.displayName ?? review.user?.username}
                        </Link>
                        <StarRating value={review.rating} size={13} />
                        <span className="text-xs text-white/30">{timeAgo(review.createdAt)}</span>
                      </div>
                      {review.text && <p className="mt-1 text-sm text-white/60">{review.text}</p>}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>

          {game.related?.length > 0 && (
            <div>
              <h2 className="mb-3 text-lg font-semibold">Similar games</h2>
              <GameRow games={game.related.slice(0, 5)} />
            </div>
          )}
        </div>

        <aside className="space-y-4">
          <Card>
            <h2 className="text-sm font-semibold uppercase tracking-wide text-white/40">Creator</h2>
            <Link to={`/profile/${game.creator.username}`} className="mt-3 flex items-center gap-3">
              <Avatar src={game.creator.avatar} name={game.creator.displayName} size={44} />
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold">{game.creator.displayName}</div>
                <div className="truncate text-xs text-white/40">@{game.creator.username}</div>
              </div>
            </Link>
            {game.creator.bio && <p className="mt-3 line-clamp-3 text-xs leading-relaxed text-white/45">{game.creator.bio}</p>}
            <div className="mt-4 grid grid-cols-2 gap-2 text-center">
              <div className="rounded-lg bg-white/[0.03] py-2">
                <div className="text-sm font-semibold">{formatNumber(game.creator.games)}</div>
                <div className="text-[11px] text-white/35">Games</div>
              </div>
              <div className="rounded-lg bg-white/[0.03] py-2">
                <div className="text-sm font-semibold">{formatNumber(game.creator.followers)}</div>
                <div className="text-[11px] text-white/35">Followers</div>
              </div>
            </div>
          </Card>

          <Card>
            <h2 className="text-sm font-semibold uppercase tracking-wide text-white/40">Details</h2>
            <dl className="mt-3 space-y-2 text-sm">
              <Detail label="Players" value={`${game.maxPlayers} max`} />
              <Detail label="Visibility" value={game.settings?.visibility ?? 'public'} />
              <Detail label="Private servers" value={game.allowPrivateServers ? 'Allowed' : 'Disabled'} />
              <Detail label="Region" value={game.settings?.region || 'Automatic'} />
              <Detail label="Created" value={formatDate(game.createdAt)} />
            </dl>
          </Card>
        </aside>
      </div>

      <Modal
        open={reviewOpen}
        onClose={() => setReviewOpen(false)}
        title="Write a review"
        description="Share your honest experience with the community."
        footer={
          <>
            <Button variant="ghost" onClick={() => setReviewOpen(false)}>Cancel</Button>
            <Button loading={busy === 'review'} onClick={() => void submitReview()}>Publish review</Button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <span className="label">Rating</span>
            <StarRating value={rating} onChange={setRating} size={28} />
          </div>
          <Field label="Review" hint={`${reviewText.length}/500 characters`}>
            <Textarea value={reviewText} onChange={(event) => setReviewText(event.target.value.slice(0, 500))} placeholder="What did you enjoy? What could be better?" />
          </Field>
        </div>
      </Modal>

      <Modal
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        title="Report game"
        description="Reports are private and reviewed by moderators."
        footer={
          <>
            <Button variant="ghost" onClick={() => setReportOpen(false)}>Cancel</Button>
            <Button variant="danger" loading={busy === 'report'} onClick={() => void submitReport()}>Submit report</Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="Reason">
            <Select value={reportReason} onChange={(event) => setReportReason(event.target.value)}>
              {REPORT_REASONS.map((reason) => (
                <option key={reason}>{reason}</option>
              ))}
            </Select>
          </Field>
          <Field label="Details">
            <Textarea value={reportText} onChange={(event) => setReportText(event.target.value.slice(0, 600))} placeholder="Add any details that will help us review this report." />
          </Field>
        </div>
      </Modal>

      <Modal
        open={privateOpen}
        onClose={() => setPrivateOpen(false)}
        title="Create a private server"
        description="Invite friends with a shareable code. You control who joins."
        footer={
          <>
            <Button variant="ghost" onClick={() => setPrivateOpen(false)}>Cancel</Button>
            <Button loading={busy === 'private'} onClick={() => void createPrivate()} disabled={!game.allowPrivateServers} icon={<Lock className="h-4 w-4" />}>
              Create server
            </Button>
          </>
        }
      >
        {game.allowPrivateServers ? (
          <div className="space-y-4">
            <div className="rounded-md border border-white/[0.07] bg-white/[0.02] p-4 text-sm text-white/55">
              A private server is created for this game and starts immediately. Share the invite code with up to {game.maxPlayers} friends.
            </div>
            <Field label="Who can join?">
              <Select value={privatePlayers} onChange={(event) => setPrivatePlayers(event.target.value as 'public' | 'private')}>
                <option value="public">Anyone with the code</option>
                <option value="private">Invited friends only</option>
              </Select>
            </Field>
          </div>
        ) : (
          <p className="text-sm text-white/50">The creator has disabled private servers for this game.</p>
        )}
      </Modal>
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="text-white/40">{label}</dt>
      <dd className="capitalize text-white/75">{value}</dd>
    </div>
  );
}
