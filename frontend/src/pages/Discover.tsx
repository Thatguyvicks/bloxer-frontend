import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import type { GameCardDTO } from '@bloxer/shared';
import { Compass, Gamepad2, KeyRound, Search, SlidersHorizontal, X } from 'lucide-react';
import { fetchGames, joinByCode } from '../lib/endpoints';
import { CATEGORIES } from '@bloxer/shared';
import { toast } from '../store/ui';
import { GameRow } from '../components/GameCard';
import { Button, EmptyState, Input, Modal, Select } from '../components/ui';

const SORTS = [
  { value: 'popular', label: 'Most popular' },
  { value: 'trending', label: 'Trending' },
  { value: 'newest', label: 'Newest' },
  { value: 'rating', label: 'Top rated' },
  { value: 'visits', label: 'Most visited' },
];

export default function DiscoverPage() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const q = params.get('q') ?? '';
  const category = params.get('category') ?? '';
  const sort = params.get('sort') ?? 'popular';
  const players = params.get('players') ?? '';
  const page = Number(params.get('page') ?? '1') || 1;
  const [search, setSearch] = useState(q);
  const [games, setGames] = useState<GameCardDTO[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showFilters, setShowFilters] = useState(false);
  const [codeOpen, setCodeOpen] = useState(false);
  const [code, setCode] = useState('');
  const [joining, setJoining] = useState(false);

  useEffect(() => setSearch(q), [q]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetchGames({ q, category, sort, players, page, pageSize: 24 })
      .then((data) => {
        if (cancelled) return;
        setGames(data.items);
        setTotal(data.total);
        setTotalPages(data.totalPages);
      })
      .catch((err: Error) => !cancelled && setError(err.message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [q, category, sort, players, page]);

  const update = (patch: Record<string, string | number | undefined>) => {
    const next = new URLSearchParams(params);
    Object.entries(patch).forEach(([key, value]) => {
      if (value === undefined || value === '') next.delete(key);
      else next.set(key, String(value));
    });
    if (patch.q !== undefined) next.delete('page');
    if (Object.keys(patch).some((key) => key !== 'page')) next.delete('page');
    setParams(next, { replace: true });
  };

  const submitSearch = (event: React.FormEvent) => {
    event.preventDefault();
    update({ q: search.trim() || undefined });
  };

  const activeFilters = useMemo(() => [category, players, sort !== 'popular' ? sort : ''].filter(Boolean), [category, players, sort]);

  const submitCode = async () => {
    if (!code.trim()) return;
    setJoining(true);
    try {
      const result = await joinByCode(code.trim().toUpperCase());
      toast.success('Joining private server', result.server.name);
      navigate(`/play/${result.server.gameId}?instance=${result.instanceId}&code=${code.trim().toUpperCase()}`);
    } catch (err) {
      toast.error('Could not join', err instanceof Error ? err.message : 'Invalid invite code');
    } finally {
      setJoining(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-4 sm:px-6 sm:py-6 lg:px-8">
      <div className="mb-5 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="page-title">Discover</h1>
          <p className="mt-1 text-sm text-white/45">Find your next adventure across {total.toLocaleString()} worlds.</p>
        </div>
        <Button variant="secondary" size="sm" onClick={() => setCodeOpen(true)} icon={<KeyRound className="h-4 w-4" />} className="shrink-0">
          <span className="hidden sm:inline">Join code</span>
        </Button>
      </div>

      <form onSubmit={submitSearch} className="mb-4 flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-white/30" />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search games, creators or tags…"
            className="h-11 pl-10"
          />
          {search && (
            <button type="button" onClick={() => { setSearch(''); update({ q: undefined }); }} className="absolute right-3 top-1/2 -translate-y-1/2 text-white/30 hover:text-white">
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
        <div className="flex gap-2">
          <Button type="submit" className="flex-1 sm:flex-none">Search</Button>
          <Button type="button" variant="secondary" onClick={() => setShowFilters((value) => !value)} icon={<SlidersHorizontal className="h-4 w-4" />} className="shrink-0">
            <span>Filters</span>
          </Button>
        </div>
      </form>

      {showFilters && (
        <div className="surface mb-5 grid gap-3 p-4 sm:grid-cols-3">
          <div>
            <span className="label">Category</span>
            <Select value={category} onChange={(event) => update({ category: event.target.value || undefined })}>
              <option value="">All categories</option>
              {CATEGORIES.map((item) => (
                <option key={item} value={item}>{item}</option>
              ))}
            </Select>
          </div>
          <div>
            <span className="label">Sort by</span>
            <Select value={sort} onChange={(event) => update({ sort: event.target.value })}>
              {SORTS.map((item) => (
                <option key={item.value} value={item.value}>{item.label}</option>
              ))}
            </Select>
          </div>
          <div>
            <span className="label">Players</span>
            <Select value={players} onChange={(event) => update({ players: event.target.value || undefined })}>
              <option value="">Any</option>
              <option value="multi">Multiplayer</option>
              <option value="single">Single player</option>
            </Select>
          </div>
        </div>
      )}

      <div className="mb-6 flex gap-2 overflow-x-auto pb-1 hide-scrollbar">
        <button
          onClick={() => update({ category: undefined })}
          className={`chip shrink-0 ${!category ? 'border-accent/30 bg-accent/10 text-accent-100' : ''}`}
        >
          All
        </button>
        {CATEGORIES.map((item) => (
          <button
            key={item}
            onClick={() => update({ category: item })}
            className={`chip shrink-0 transition hover:text-white ${category === item ? 'border-accent/30 bg-accent/10 text-accent-100' : ''}`}
          >
            {item}
          </button>
        ))}
      </div>

      {activeFilters.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center gap-2 text-xs text-white/40">
          <span>Filters:</span>
          {category && <button onClick={() => update({ category: undefined })} className="chip">Category: {category} <X className="h-3 w-3" /></button>}
          {players && <button onClick={() => update({ players: undefined })} className="chip">Players: {players} <X className="h-3 w-3" /></button>}
          {sort !== 'popular' && <button onClick={() => update({ sort: 'popular' })} className="chip">Sort: {sort} <X className="h-3 w-3" /></button>}
        </div>
      )}

      {error ? (
        <EmptyState
          icon={<Compass className="h-6 w-6" />}
          title="Could not load games"
          description={error}
          action={<Button onClick={() => window.location.reload()}>Retry</Button>}
        />
      ) : loading ? (
        <GameRow games={[]} loading />
      ) : games.length === 0 ? (
        <EmptyState
          icon={<Gamepad2 className="h-6 w-6" />}
          title="No games found"
          description="Try a different search, category or sort order."
          action={activeFilters.length ? <Button variant="secondary" onClick={() => setParams({}, { replace: true })}>Clear filters</Button> : undefined}
        />
      ) : (
        <>
          <GameRow games={games} />
          {totalPages > 1 && (
            <div className="mt-8 flex items-center justify-center gap-3">
              <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => update({ page: page - 1 })}>
                Previous
              </Button>
              <span className="text-sm text-white/45">
                Page {page} of {totalPages}
              </span>
              <Button variant="secondary" size="sm" disabled={page >= totalPages} onClick={() => update({ page: page + 1 })}>
                Next
              </Button>
            </div>
          )}
        </>
      )}

      <Modal
        open={codeOpen}
        onClose={() => setCodeOpen(false)}
        title="Join with an invite code"
        description="Private servers have a short code you can share with friends."
        footer={
          <>
            <Button variant="ghost" onClick={() => setCodeOpen(false)}>Cancel</Button>
            <Button loading={joining} onClick={() => void submitCode()} disabled={!code.trim()}>Join server</Button>
          </>
        }
      >
        <Input
          value={code}
          onChange={(event) => setCode(event.target.value.toUpperCase().slice(0, 12))}
          placeholder="ABC123"
          autoFocus
          className="text-center text-lg font-mono tracking-[0.3em]"
        />
      </Modal>
    </div>
  );
}
