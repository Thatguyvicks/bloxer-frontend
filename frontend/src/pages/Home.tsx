import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowRight, Compass, Flame, Gamepad2, Sparkles, TrendingUp, Users, Zap } from 'lucide-react';
import type { GameCardDTO } from '@bloxer/shared';
import { fetchGames, fetchHome, fetchRecentlyPlayed } from '../lib/endpoints';
import type { HomeFeed } from '../lib/types';
import { formatNumber } from '../lib/format';
import { useAuthStore } from '../store/auth';
import { gameThumbnail, generatedThumbnail } from '../lib/thumbnail';
import { GameCard, GameRow } from '../components/GameCard';
import { Badge, Button, Card, EmptyState, GameCardSkeleton, SectionHeading } from '../components/ui';

export default function HomePage() {
  const user = useAuthStore((state) => state.user);
  const [feed, setFeed] = useState<HomeFeed | null>(null);
  const [recent, setRecent] = useState<GameCardDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [trending, setTrending] = useState<GameCardDTO[]>([]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    Promise.all([fetchHome(), fetchRecentlyPlayed().catch(() => ({ items: [] })), fetchGames({ sort: 'trending', pageSize: 8 }).catch(() => ({ items: [] }))])
      .then(([home, recentPlayed, trend]) => {
        if (cancelled) return;
        setFeed(home);
        setRecent((recentPlayed.items as GameCardDTO[]).map(normalizeCard));
        setTrending(trend.items);
      })
      .catch((err: Error) => !cancelled && setError(err.message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, []);

  const hero = feed?.featured?.[0] ?? feed?.popular?.[0] ?? null;
  const heroImage = hero ? gameThumbnail(hero.thumbnail, hero.title, hero.category) : '';

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-4 sm:px-6 sm:py-6 lg:px-8">
      {/* Hero */}
      <section className="mb-8">
        {hero ? (
          <div className="relative overflow-hidden rounded-xl border border-white/[0.07] bg-ink-850">
            <div className="absolute inset-0">
              {heroImage ? (
                <img src={heroImage} alt="" className="h-full w-full object-cover opacity-40" />
              ) : (
                <div className="h-full w-full bg-gradient-to-br from-accent-800 via-ink-850 to-ink-900" />
              )}
              <div className="absolute inset-0 bg-gradient-to-r from-ink-950 via-ink-950/80 to-transparent" />
            </div>
            <div className="relative max-w-2xl px-4 py-7 sm:px-10 sm:py-14 lg:py-16">
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <Badge tone="accent">
                  <Sparkles className="h-3 w-3" /> Featured
                </Badge>
                <Badge>{hero.category}</Badge>
                {hero.featured && <Badge tone="warning">Editor's pick</Badge>}
              </div>
              <motion.h1
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                className="text-[1.9rem] font-black leading-[1.05] tracking-[-0.03em] sm:text-5xl"
              >
                {hero.title}
              </motion.h1>
              <p className="mt-3 line-clamp-2 max-w-xl text-sm leading-relaxed text-white/60 sm:text-base">{hero.description}</p>
              <div className="mt-4 flex flex-wrap items-center gap-4 text-sm text-white/50">
                <span className="inline-flex items-center gap-1.5">
                  <Users className="h-4 w-4 text-accent-300" /> {formatNumber(hero.activePlayers)} playing now
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Gamepad2 className="h-4 w-4 text-aqua" /> {formatNumber(hero.totalVisits)} visits
                </span>
                <span>by {hero.creator.displayName}</span>
              </div>
              <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap">
                <Link to={`/play/${hero.slug}`} className="sm:w-auto">
                  <Button size="lg" className="w-full sm:w-auto" icon={<Zap className="h-4 w-4" />}>
                    Play now
                  </Button>
                </Link>
                <Link to={`/game/${hero.slug}`} className="sm:w-auto">
                  <Button size="lg" className="w-full sm:w-auto" variant="secondary">
                    View details
                  </Button>
                </Link>
              </div>
            </div>
          </div>
        ) : loading ? (
          <div className="skeleton h-60 rounded-xl sm:h-80" />
        ) : (
          <Card className="p-10 text-center">
            <h1 className="text-2xl font-bold">The Bloxer universe is waiting</h1>
            <p className="mt-2 text-sm text-white/45">
              No games have been published yet. {user?.role === 'player' ? 'Become a creator and publish the first one.' : 'Publish your first game in Studio.'}
            </p>
            <Link to="/studio" className="mt-5 inline-block">
              <Button>Open Studio</Button>
            </Link>
          </Card>
        )}
      </section>

      {error && (
        <Card className="mb-8 border-danger/30 bg-danger/5">
          <div className="text-sm text-red-200">{error}</div>
        </Card>
      )}

      {/* Quick categories */}
      {feed?.categories?.length ? (
        <div className="mb-8 flex gap-2 overflow-x-auto pb-1 hide-scrollbar">
          <Link to="/discover" className="chip shrink-0 border-accent/30 bg-accent/10 text-accent-100">
            <Compass className="h-3.5 w-3.5" /> All games
          </Link>
          {feed.categories.slice(0, 10).map((category) => (
            <Link
              key={category.name}
              to={`/discover?category=${encodeURIComponent(category.name)}`}
              className="chip shrink-0 transition hover:border-white/20 hover:bg-white/[0.08] hover:text-white"
            >
              {category.name}
            </Link>
          ))}
        </div>
      ) : null}

      {recent.length > 0 && (
        <section className="mb-9">
          <SectionHeading
            title="Jump back in"
            subtitle="Games you played recently"
            action={
              <Link to="/discover" className="text-sm font-medium text-accent-300 hover:text-accent-200">
                See all
              </Link>
            }
          />
          <GameRow games={recent.slice(0, 5)} />
        </section>
      )}

      <section className="mb-9">
        <SectionHeading
          title="Recommended for you"
          subtitle={user ? `Picked from games you and creators you follow enjoy` : 'Popular right now'}
          action={
            <Link to="/discover" className="inline-flex items-center gap-1 text-sm font-medium text-accent-300 hover:text-accent-200">
              Explore <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          }
        />
        {loading ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {Array.from({ length: 5 }).map((_, index) => (
              <GameCardSkeleton key={index} />
            ))}
          </div>
        ) : feed?.recommended?.length ? (
          <GameRow games={feed.recommended.slice(0, 5)} />
        ) : feed?.popular?.length ? (
          <GameRow games={feed.popular.slice(0, 5)} />
        ) : (
          <EmptyState icon={<Gamepad2 className="h-6 w-6" />} title="No recommendations yet" description="Play a few games and we'll find your next favourite." />
        )}
      </section>

      {feed?.popular?.length ? (
        <section className="mb-9">
          <SectionHeading title="Popular now" subtitle="Most active worlds across Bloxer" action={<Link to="/discover?sort=popular" className="text-sm text-accent-300">See all</Link>} />
          <GameRow games={feed.popular.slice(0, 10)} />
        </section>
      ) : null}

      {(trending.length > 0 || feed?.trending?.length) && (
        <section className="mb-9">
          <SectionHeading
            title="Trending this week"
            subtitle="Rising fast with players"
            action={
              <span className="inline-flex items-center gap-1.5 text-xs text-white/35">
                <Flame className="h-3.5 w-3.5 text-orange-400" /> Updated live
              </span>
            }
          />
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {(trending.length ? trending : feed?.trending ?? []).slice(0, 4).map((game, index) => (
              <TrendingRow key={game.id} game={game} rank={index + 1} />
            ))}
          </div>
        </section>
      )}

      {/* Create CTA */}
      <section className="overflow-hidden rounded-xl border border-accent/20 bg-gradient-to-r from-accent/15 via-ink-850 to-ink-850 p-6 sm:p-8">
        <div className="flex flex-col items-stretch justify-between gap-5 sm:flex-row sm:items-center">
          <div className="flex items-start gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-accent text-white shadow-glow">
              <TrendingUp className="h-6 w-6" />
            </div>
            <div>
              <h2 className="text-xl font-bold tracking-tight">Turn your idea into a world</h2>
              <p className="mt-1 max-w-lg text-sm text-white/50">
                Build with the Bloxer Studio, add logic and scripts, publish instantly and earn from game passes and items.
              </p>
            </div>
          </div>
          <Link to="/studio" className="sm:w-auto">
            <Button size="lg" className="w-full sm:w-auto">Start creating</Button>
          </Link>
        </div>
      </section>
    </div>
  );
}

function TrendingRow({ game, rank }: { game: GameCardDTO; rank: number }) {
  const navigate = useNavigate();
  return (
    <button
      onClick={() => navigate(`/game/${game.slug}`)}
      className="surface surface-hover flex items-center gap-3 p-3 text-left"
    >
      <span className="w-6 shrink-0 text-center text-lg font-black text-white/20">{rank}</span>
      <div className="relative h-14 w-20 shrink-0 overflow-hidden rounded-md bg-ink-800">
        <img
          src={gameThumbnail(game.thumbnail, game.title, game.category)}
          alt=""
          onError={(event) => {
            const fallback = generatedThumbnail(game.title, game.category);
            if (event.currentTarget.src !== fallback) event.currentTarget.src = fallback;
          }}
          className="h-full w-full object-cover"
          loading="lazy"
        />
      </div>
      <div className="min-w-0">
        <div className="truncate text-sm font-semibold">{game.title}</div>
        <div className="mt-0.5 flex items-center gap-2 text-xs text-white/40">
          <span className="inline-flex items-center gap-1">
            <Users className="h-3 w-3" /> {formatNumber(game.activePlayers)}
          </span>
          <span>·</span>
          <span>{game.category}</span>
        </div>
      </div>
    </button>
  );
}

function normalizeCard(input: unknown): GameCardDTO {
  const game = input as GameCardDTO & { creator?: GameCardDTO['creator'] | string; creatorUsername?: string };
  if (typeof game.creator === 'string') {
    return { ...game, creator: { id: '', username: game.creator, displayName: game.creatorUsername ?? game.creator, avatar: '' } };
  }
  return game;
}
