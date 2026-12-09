import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Play, Star, Users } from 'lucide-react';
import type { GameCardDTO } from '@bloxer/shared';
import { formatNumber } from '../lib/format';
import { gameThumbnail, generatedThumbnail } from '../lib/thumbnail';
import { Badge } from './ui';

const fallbackGradient = [
  'from-accent-700 via-accent-900 to-ink-900',
  'from-cyan-700 via-sky-900 to-ink-900',
  'from-pink-700 via-rose-900 to-ink-900',
  'from-amber-600 via-orange-900 to-ink-900',
  'from-emerald-700 via-teal-900 to-ink-900',
];

export function GameCard({ game, index = 0, compact = false }: { game: GameCardDTO; index?: number; compact?: boolean }) {
  const title = game?.title || 'Untitled game';
  const creator = game?.creator;
  const thumbnail = gameThumbnail(game?.thumbnail, title, game?.category);
  const gradient = fallbackGradient[(title.length + index) % fallbackGradient.length];
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, delay: Math.min(index * 0.03, 0.3) }}
    >
      <Link
        to={`/game/${game?.slug || ''}`}
        className="group block overflow-hidden rounded-lg border border-white/[0.06] bg-ink-850 transition-all duration-200 hover:-translate-y-0.5 hover:border-white/[0.14] hover:shadow-card"
      >
        <div className={`relative aspect-video overflow-hidden bg-gradient-to-br ${gradient}`}>
          {thumbnail ? (
            <img
              src={thumbnail}
              alt={title}
              loading="lazy"
              onError={(event) => {
                const fallback = generatedThumbnail(title, game?.category);
                if (event.currentTarget.src !== fallback) event.currentTarget.src = fallback;
              }}
              className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-4xl font-black tracking-tight text-white/20">
              {title.slice(0, 2).toUpperCase()}
            </div>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent opacity-80" />
          <div className="absolute left-2 top-2 flex gap-1.5">
            {game.featured && <Badge tone="warning">Featured</Badge>}
          </div>
          <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-black/55 px-2 py-0.5 text-[11px] font-medium text-white/85 backdrop-blur">
              <Users className="h-3 w-3" /> {formatNumber(game.activePlayers)}
            </span>
            {game.ratingCount > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-black/55 px-2 py-0.5 text-[11px] font-medium text-white/85 backdrop-blur">
                <Star className="h-3 w-3 fill-gold text-gold" /> {game.averageRating.toFixed(1)}
              </span>
            )}
          </div>
          <div className="absolute inset-0 flex items-center justify-center opacity-0 transition group-hover:opacity-100">
            <span className="flex h-11 w-11 items-center justify-center rounded-lg bg-accent text-white shadow-glow">
              <Play className="ml-0.5 h-5 w-5 fill-white" />
            </span>
          </div>
        </div>
        <div className={compact ? 'p-3' : 'p-4'}>
          <h3 className="truncate text-sm font-semibold text-white">{title}</h3>
          <div className="mt-0.5 flex items-center justify-between gap-2">
            <p className="truncate text-xs text-white/40">by {creator?.displayName || creator?.username || 'Bloxer creator'}</p>
            <span className="shrink-0 text-[11px] text-white/30">{formatNumber(game.totalVisits)} visits</span>
          </div>
        </div>
      </Link>
    </motion.div>
  );
}

export function GameRow({ games, loading }: { games: GameCardDTO[]; loading?: boolean }) {
  if (loading) {
    return (
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
        {Array.from({ length: 5 }).map((_, index) => (
          <div key={index} className="overflow-hidden rounded-lg border border-white/[0.06] bg-ink-850">
            <div className="skeleton aspect-video rounded-none" />
            <div className="space-y-2 p-4">
              <div className="skeleton h-4 w-2/3" />
              <div className="skeleton h-3 w-1/2" />
            </div>
          </div>
        ))}
      </div>
    );
  }
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
      {games.map((game, index) => (
        <GameCard key={game.id} game={game} index={index} />
      ))}
    </div>
  );
}
