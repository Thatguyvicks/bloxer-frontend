import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Canvas } from '@react-three/fiber';
import { io, type Socket } from 'socket.io-client';
import {
  ArrowLeft,
  Coins,
  Crosshair,
  Flag,
  LogOut,
  MessageSquare,
  Send,
  Trophy,
  Users,
  X,
  Zap,
} from 'lucide-react';
import type { PlayerNetState, SceneData } from '@bloxer/shared';
import { normalizeKenneyScene, SOCKET_EVENTS } from '@bloxer/shared';
import type { GameDetail, JoinResult } from '../lib/types';
import { fetchGame, joinGame, leaveGame } from '../lib/endpoints';
import { ApiError } from '../lib/api';
import { getGraphicsPreference, getGraphicsProfile, type GraphicsQuality } from '../lib/graphics';
import { useAuthStore } from '../store/auth';
import { toast } from '../store/ui';
import { formatNumber } from '../lib/format';
import { usePlayerInput } from '../player/input';
import { GameWorld, PlayerController, RemotePlayers, WebGLContextMonitor } from '../player/World';
import { Badge, Button, Spinner } from '../components/ui';

interface JoinPayload {
  instanceId: string;
  gameId: string;
  title: string;
  playerId: string;
  player: PlayerNetState;
  world: SceneData['world'];
  serverTime: number;
}

interface StatePayload {
  players: PlayerNetState[];
  serverTime: number;
  collected: string[];
  opened: string[];
  hidden: string[];
  roundStartedAt: number | null;
  roundSeconds?: number;
}

interface ChatEntry {
  userId: string;
  username: string;
  message: string;
  at: number;
  system?: boolean;
}

interface GameEventPayload {
  type: string;
  objectId?: string;
  userId?: string;
  message?: string;
  text?: string;
  points?: number;
  score?: number;
  username?: string;
  sound?: string;
  reason?: string;
  position?: { x: number; y: number; z: number };
}

export default function PlayerPage() {
  const { slug = '' } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const user = useAuthStore((state) => state.user);

  const [game, setGame] = useState<GameDetail | null>(null);
  const [status, setStatus] = useState<'loading' | 'joining' | 'connecting' | 'playing' | 'error'>('loading');
  const [error, setError] = useState<string | null>(null);
  const [players, setPlayers] = useState<PlayerNetState[]>([]);
  const [selfId, setSelfId] = useState<string>('');
  const [collected, setCollected] = useState<Set<string>>(new Set());
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [score, setScore] = useState(0);
  const [coins, setCoins] = useState(0);
  const [round, setRound] = useState<{ startedAt: number | null; seconds?: number }>({ startedAt: null });
  const [chat, setChat] = useState<ChatEntry[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [chatOpen, setChatOpen] = useState(false);
  const [scoreOpen, setScoreOpen] = useState(false);
  const [webglLost, setWebglLost] = useState(false);
  const [graphicsPreference, setGraphicsPreference] = useState<GraphicsQuality>(() => getGraphicsPreference());

  const socketRef = useRef<Socket | null>(null);
  const sessionRef = useRef<{ gameId: string; instanceId: string } | null>(null);
  const leftRef = useRef(false);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const onGraphicsChange = (event: Event) => setGraphicsPreference((event as CustomEvent<GraphicsQuality>).detail);
    window.addEventListener('bloxer:graphics-quality', onGraphicsChange);
    return () => window.removeEventListener('bloxer:graphics-quality', onGraphicsChange);
  }, []);

  const doLeave = useCallback(async () => {
    if (leftRef.current) return;
    leftRef.current = true;
    const socket = socketRef.current;
    socketRef.current = null;
    socket?.removeAllListeners();
    socket?.disconnect();
    usePlayerInput.getState().reset();
    const session = sessionRef.current;
    sessionRef.current = null;
    if (session) {
      await leaveGame(session.gameId, session.instanceId).catch(() => undefined);
    }
  }, []);

  const leaveAndExit = useCallback(async () => {
    await doLeave();
    navigate(`/game/${slug}`, { replace: true });
  }, [doLeave, navigate, slug]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const detail = await fetchGame(slug);
        if (cancelled) return;
        setGame(detail);
        setStatus('joining');

        let session: JoinResult;
        try {
          session = await joinGame(detail.id, {
            inviteCode: params.get('invite') ?? undefined,
            instanceId: params.get('instance') ?? undefined,
          });
        } catch (err) {
          if (cancelled) return;
          const message = err instanceof ApiError && err.status === 404
            ? 'This game could not be found or is no longer published.'
            : err instanceof ApiError && err.status === 503
              ? 'Game servers are temporarily unavailable. Please try again shortly.'
              : err instanceof Error ? err.message : 'Could not join this game.';
          setError(message);
          setStatus('error');
          return;
        }
        if (cancelled) {
          void leaveGame(detail.id, session.instanceId).catch(() => undefined);
          return;
        }
        sessionRef.current = { gameId: detail.id, instanceId: session.instanceId };
        leftRef.current = false;
        setStatus('connecting');

        const socket = io(session.socketUrl, {
          path: '/socket.io',
          transports: ['websocket', 'polling'],
          auth: { token: session.token, instanceId: session.instanceId },
          reconnection: true,
          reconnectionDelay: 900,
          reconnectionDelayMax: 8000,
        });
        socketRef.current = socket;

        let joinTimer = window.setTimeout(() => {
          if (socketRef.current === socket && !socket.connected) {
            setError('Could not reach the game server. It may still be starting up.');
            setStatus('error');
          }
        }, 12_000);

        socket.on('connect', () => {
          window.clearTimeout(joinTimer);
        });

        socket.on(SOCKET_EVENTS.JOIN, (payload: JoinPayload) => {
          if (cancelled) return;
          window.clearTimeout(joinTimer);
          setSelfId(payload.playerId);
          setPlayers([payload.player]);
          setScore(payload.player.score);
          setCoins(payload.player.coins);
          setStatus('playing');
          setChat([
            {
              userId: 'system',
              username: 'Bloxer',
              message: `Welcome to ${payload.title}. Drag to look, WASD to move, Space to jump.`,
              at: Date.now(),
              system: true,
            },
          ]);
        });

        socket.on(SOCKET_EVENTS.STATE, (payload: StatePayload) => {
          if (cancelled) return;
          setPlayers(payload.players ?? []);
          setCollected(new Set(payload.collected ?? []));
          setHidden(new Set(payload.hidden ?? []));
          setRound({ startedAt: payload.roundStartedAt ?? null, seconds: payload.roundSeconds });
        });

        socket.on(SOCKET_EVENTS.PLAYERS, (payload: PlayerNetState[]) => {
          if (cancelled) return;
          setPlayers(Array.isArray(payload) ? payload : []);
        });

        socket.on(SOCKET_EVENTS.CHAT, (payload: ChatEntry) => {
          if (cancelled) return;
          setChat((current) => [...current.slice(-79), payload]);
        });

        socket.on(SOCKET_EVENTS.SCORE, (payload: { userId: string; score: number; coins: number }) => {
          if (cancelled) return;
          setPlayers((current) =>
            current.map((player) =>
              player.userId === payload.userId ? { ...player, score: payload.score, coins: payload.coins } : player,
            ),
          );
          if (payload.userId === useAuthStore.getState().user?.id) {
            setScore(payload.score);
            setCoins(payload.coins);
          }
        });

        socket.on(SOCKET_EVENTS.EVENT, (payload: GameEventPayload) => {
          if (cancelled || !payload) return;
          if (payload.type === 'collected' && payload.objectId) {
            setCollected((current) => new Set(current).add(payload.objectId!));
          } else if (payload.type === 'checkpoint' && payload.objectId) {
            setCollected((current) => new Set(current).add(payload.objectId!));
            const ownEvent = payload.userId === useAuthStore.getState().user?.id;
            if (ownEvent && payload.position) usePlayerInput.getState().setCheckpoint(payload.position);
            toast.success('Checkpoint reached', ownEvent ? 'Your respawn point has been updated.' : undefined);
          } else if (payload.type === 'respawn' && payload.position && payload.userId === useAuthStore.getState().user?.id) {
            usePlayerInput.getState().setRespawn(payload.position);
          } else if (payload.type === 'message') {
            const text = payload.message ?? payload.text;
            if (text) setChat((current) => [...current.slice(-79), { userId: 'system', username: 'Game', message: text, at: Date.now(), system: true }]);
          } else if (payload.type === 'server_shutdown') {
            toast.info('Game server closed', payload.reason ?? 'The server is shutting down.');
            void doLeave().then(() => navigate(`/game/${slug}`, { replace: true }));
          } else if (payload.type === 'teleport' && payload.position) {
            toast.info('Teleported');
          }
        });

        socket.on(SOCKET_EVENTS.ROUND, (payload: { type: string; startedAt?: number; reason?: string }) => {
          if (cancelled) return;
          if (payload.type === 'start') setRound({ startedAt: payload.startedAt ?? Date.now() });
          if (payload.type === 'end') toast.info('Round ended', payload.reason ?? 'Scores have been recorded.');
        });

        socket.on(SOCKET_EVENTS.KICK, (payload: { reason?: string }) => {
          if (cancelled) return;
          toast.info('Removed from server', payload?.reason ?? 'You left the game.');
          void doLeave();
        });

        socket.on(SOCKET_EVENTS.ERROR, (payload: { message?: string; code?: string }) => {
          if (cancelled) return;
          setError(payload?.message ?? 'The game server reported an error.');
          setStatus('error');
          void doLeave();
        });

        socket.on('connect_error', (err: Error) => {
          if (cancelled) return;
          setError(
            err.message === 'unauthorized'
              ? 'Your game session expired. Please join again.'
              : err.message === 'instance_not_found'
                ? 'This server is no longer available.'
                : `Could not connect to the game server${err.message ? ` (${err.message})` : ''}.`,
          );
          setStatus('error');
        });

        socket.on('disconnect', (reason) => {
          if (cancelled) return;
          if (reason === 'io client disconnect') return;
          if (reason === 'io server disconnect') {
            setError('The game server closed your connection.');
            setStatus('error');
            return;
          }
          setStatus('connecting');
        });

        const cleanupTimer = joinTimer;
        socket.once('disconnect', () => window.clearTimeout(cleanupTimer));
      } catch (err) {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Could not load this game.');
        setStatus('error');
      }
    })();

    return () => {
      cancelled = true;
      void doLeave();
    };
  }, [slug, params, doLeave, navigate]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [chat, chatOpen]);

  const sendChat = (event: React.FormEvent) => {
    event.preventDefault();
    const message = chatInput.trim().slice(0, 200);
    if (!message || !socketRef.current) return;
    socketRef.current.emit(SOCKET_EVENTS.CHAT, message);
    setChatInput('');
  };

  const collect = useCallback((objectId: string) => {
    socketRef.current?.emit(SOCKET_EVENTS.EVENT, { type: 'collect', objectId });
    setCollected((current) => new Set(current).add(objectId));
  }, []);

  const self = useMemo(() => players.find((player) => player.userId === selfId), [players, selfId]);
  const sortedPlayers = useMemo(() => [...players].sort((a, b) => b.score - a.score), [players]);
  // Must run unconditionally: this component returns early below, and calling a
  // hook after those returns changes the hook order between renders.
  const scene = useMemo(() => (game?.scene ? normalizeKenneyScene(game.scene) : undefined), [game?.scene]);

  if (status === 'loading') {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-ink-950">
        <Spinner className="h-6 w-6" />
        <p className="text-sm text-white/45">Loading game…</p>
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-ink-950 px-6 text-center">
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-danger/15 text-red-300">
          <X className="h-7 w-7" />
        </div>
        <h1 className="text-xl font-semibold">Could not join the game</h1>
        <p className="max-w-md text-sm text-white/45">{error ?? 'The server may be full or unavailable.'}</p>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => navigate(`/game/${slug}`)} icon={<ArrowLeft className="h-4 w-4" />}>
            Back to game
          </Button>
          <Button onClick={() => window.location.reload()}>Try again</Button>
        </div>
        {game && <p className="text-xs text-white/25">{game.title}</p>}
      </div>
    );
  }

  if ((status === 'joining' || status === 'connecting') && !game) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-ink-950">
        <Spinner className="h-6 w-6" />
        <p className="text-sm text-white/45">Allocating a game server…</p>
      </div>
    );
  }

  const graphics = getGraphicsProfile(graphicsPreference);
  const is2DGame = scene?.world.gameMode === '2d';

  return (
    <div className="fixed inset-0 overflow-hidden bg-ink-950">
      {scene && status === 'playing' ? (
        <Canvas
          orthographic={false}
          dpr={graphics.dpr}
          shadows={graphics.shadows}
          gl={{ antialias: graphics.antialias, powerPreference: graphics.quality === 'high' || graphics.quality === 'ultra' ? 'high-performance' : 'low-power' }}
          camera={{ position: [0, 2, 0], fov: 70, near: 0.1, far: 500 }}
          className="game-viewport"
        >
          <WebGLContextMonitor onContextChange={setWebglLost} />
          <GameWorld scene={scene} collected={collected} hidden={hidden} quality={graphics.quality} />
          <RemotePlayers players={players} selfId={selfId} />
          <PlayerController scene={scene} socket={socketRef.current} selfId={selfId} collected={collected} onCollect={collect} />
        </Canvas>
      ) : (
        <div className="flex h-full flex-col items-center justify-center gap-3">
          <Spinner className="h-6 w-6" />
          <p className="text-sm text-white/45">
            {status === 'connecting' ? 'Connecting to the game server…' : 'Starting your session…'}
          </p>
        </div>
      )}
      {webglLost && (
        <div className="pointer-events-none absolute inset-0 z-40 flex items-center justify-center bg-black/65 px-6 text-center text-sm text-white/80">
          Graphics paused while the browser restores the game view…
        </div>
      )}

      {/* Top HUD */}
      <div className="pointer-events-none absolute inset-x-0 top-0 safe-top">
        <div className="flex items-start justify-between gap-2 p-3">
          <div className="pointer-events-auto flex items-center gap-2">
            <Button variant="secondary" size="sm" onClick={() => void leaveAndExit()} icon={<ArrowLeft className="h-4 w-4" />}>
              <span className="hidden sm:inline">Leave</span>
            </Button>
            {game && (
              <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-black/45 px-3 py-1.5 backdrop-blur">
                <span className="max-w-[140px] truncate text-sm font-semibold sm:max-w-[260px]">{game.title}</span>
                {round.startedAt && <Badge tone="accent">Round live</Badge>}
              </div>
            )}
          </div>

          <div className="pointer-events-auto flex items-center gap-1.5">
            <div className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-black/45 px-3 py-1.5 text-sm font-semibold text-gold backdrop-blur">
              <Coins className="h-4 w-4" /> {formatNumber(coins)}
            </div>
            <div className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-black/45 px-3 py-1.5 text-sm font-semibold text-white backdrop-blur">
              <Trophy className="h-4 w-4 text-gold" /> {formatNumber(score)}
            </div>
            <button
              onClick={() => setScoreOpen((value) => !value)}
              className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-black/45 px-3 py-1.5 text-sm font-semibold text-white/80 backdrop-blur hover:text-white"
              aria-label="Player list"
            >
              <Users className="h-4 w-4" /> {players.length}
            </button>
            <Button variant="secondary" size="sm" onClick={() => void leaveAndExit()} icon={<LogOut className="h-4 w-4" />}>
              <span className="hidden sm:inline">Exit</span>
            </Button>
          </div>
        </div>

        {scoreOpen && (
          <div className="pointer-events-auto absolute right-3 top-16 w-64 rounded-xl border border-white/10 bg-black/70 p-2 shadow-float backdrop-blur">
            <div className="mb-1 flex items-center justify-between px-1.5 py-1 text-xs font-semibold uppercase tracking-wider text-white/40">
              <span>Players</span>
              <button onClick={() => setScoreOpen(false)} aria-label="Close"><X className="h-3.5 w-3.5" /></button>
            </div>
            <div className="max-h-64 space-y-0.5 overflow-y-auto thin-scroll">
              {sortedPlayers.map((player, index) => (
                <div key={player.id} className="flex items-center gap-2 rounded-lg px-1.5 py-1.5 text-sm hover:bg-white/[0.04]">
                  <span className="w-4 text-center text-xs text-white/35">{index + 1}</span>
                  <span className="min-w-0 flex-1 truncate">{player.displayName}</span>
                  <span className="text-xs font-semibold text-gold">{formatNumber(player.score)}</span>
                </div>
              ))}
              {players.length === 0 && <p className="px-2 py-3 text-center text-xs text-white/30">No players yet.</p>}
            </div>
          </div>
        )}
      </div>

      {/* Crosshair */}
      {!is2DGame && <div className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-white/35">
        <Crosshair className="h-5 w-5" />
      </div>}

      {/* Desktop chat */}
      <div className="pointer-events-none absolute bottom-4 left-4 hidden w-80 md:block">
        <div className="pointer-events-auto">
          <div className="mb-1.5 flex items-center justify-between rounded-t-xl border border-b-0 border-white/10 bg-black/50 px-3 py-1.5 text-xs font-semibold text-white/55 backdrop-blur">
            <span className="flex items-center gap-1.5"><MessageSquare className="h-3.5 w-3.5" /> Chat</span>
          </div>
          <div className="h-40 overflow-y-auto border border-white/10 bg-black/40 p-2 text-xs thin-scroll backdrop-blur">
            {chat.map((entry, index) => (
              <div key={`${entry.at}-${index}`} className="mb-1 break-words leading-relaxed">
                <span className={entry.system ? 'text-aqua' : 'font-semibold text-accent-300'}>{entry.username}</span>
                <span className="text-white/70"> {entry.message}</span>
              </div>
            ))}
            <div ref={chatEndRef} />
          </div>
          <form onSubmit={sendChat} className="flex gap-1.5 rounded-b-xl border border-t-0 border-white/10 bg-black/50 p-1.5 backdrop-blur">
            <input
              value={chatInput}
              onChange={(event) => setChatInput(event.target.value.slice(0, 200))}
              placeholder="Say something…"
              className="input h-8 flex-1 border-0 bg-white/[0.06] text-xs"
              maxLength={200}
            />
            <Button type="submit" size="sm" disabled={!chatInput.trim()} aria-label="Send chat">
              <Send className="h-3.5 w-3.5" />
            </Button>
          </form>
        </div>
      </div>

      {/* Mobile controls */}
      {scene?.world.mobileControls && <div className="absolute inset-x-0 bottom-0 flex items-end justify-between p-4 pb-[calc(1rem+var(--safe-bottom))] md:hidden">
        <Joystick />
        <div className="flex flex-col items-end gap-2">
          <span className="rounded-full bg-black/35 px-2 py-1 text-[10px] text-white/55">{is2DGame ? 'Side view · move + jump' : 'Drag screen to look'}</span>
          <button
            onClick={() => setChatOpen(true)}
            className="flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-black/45 text-white/75 backdrop-blur active:bg-white/15"
            aria-label="Open chat"
          >
            <MessageSquare className="h-5 w-5" />
          </button>
          <button
            onClick={() => usePlayerInput.getState().setInteract(true)}
            className="flex h-14 w-14 items-center justify-center rounded-full border border-white/15 bg-black/45 text-sm font-bold text-white/80 backdrop-blur active:bg-white/15"
            aria-label="Interact"
          >
            <Zap className="h-5 w-5" />
          </button>
          <button
            onClick={() => usePlayerInput.getState().setJump(true)}
            className="flex h-16 w-16 items-center justify-center rounded-full border border-white/20 bg-accent/70 font-bold text-white shadow-glow backdrop-blur active:bg-accent"
            aria-label="Jump"
          >
            Jump
          </button>
        </div>
      </div>}

      {/* Mobile chat drawer */}
      {chatOpen && (
        <div className="absolute inset-0 z-30 flex flex-col justify-end bg-black/50 backdrop-blur-sm md:hidden" onClick={() => setChatOpen(false)}>
          <div className="max-h-[70vh] rounded-t-2xl border-t border-white/10 bg-ink-900 p-3" onClick={(event) => event.stopPropagation()}>
            <div className="mb-2 flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-sm font-semibold"><MessageSquare className="h-4 w-4" /> Chat</span>
              <button onClick={() => setChatOpen(false)} aria-label="Close chat"><X className="h-5 w-5 text-white/50" /></button>
            </div>
            <div className="mb-2 h-52 overflow-y-auto rounded-xl bg-black/30 p-2 text-xs thin-scroll">
              {chat.map((entry, index) => (
                <div key={`${entry.at}-${index}`} className="mb-1 break-words">
                  <span className={entry.system ? 'text-aqua' : 'font-semibold text-accent-300'}>{entry.username}</span>
                  <span className="text-white/70"> {entry.message}</span>
                </div>
              ))}
              <div ref={chatEndRef} />
            </div>
            <form onSubmit={(event) => { sendChat(event); setChatOpen(false); }} className="flex gap-2">
              <input
                ref={inputRef}
                value={chatInput}
                onChange={(event) => setChatInput(event.target.value.slice(0, 200))}
                placeholder="Say something…"
                className="input h-10 flex-1 text-sm"
                maxLength={200}
                autoFocus
              />
              <Button type="submit" disabled={!chatInput.trim()} aria-label="Send chat">
                <Send className="h-4 w-4" />
              </Button>
            </form>
          </div>
        </div>
      )}

      {/* Watermark / creator link */}
      {game && (
        <div className="pointer-events-auto absolute bottom-1 left-1/2 hidden -translate-x-1/2 text-[10px] text-white/25 md:block">
          <Link to={`/game/${game.slug}`} className="hover:text-white/60">
            {game.title} by {game.creator.displayName}
          </Link>
          {user && <span className="ml-2">· {self ? `@${self.username}` : `@${user.username}`}</span>}
        </div>
      )}

      {status === 'connecting' && scene && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/40">
          <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-black/70 px-4 py-2 text-sm text-white/70 backdrop-blur">
            <Spinner className="h-4 w-4" /> Reconnecting…
          </div>
        </div>
      )}

      {!game && (
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="flex items-center gap-2 text-sm text-white/45"><Spinner className="h-4 w-4" /> Loading world…</div>
        </div>
      )}

      <div className="pointer-events-none absolute left-3 top-1/2 hidden -translate-y-1/2 flex-col gap-1 text-[10px] text-white/25 lg:flex">
        <span className="flex items-center gap-1"><Flag className="h-3 w-3" /> {game?.scene?.world?.mobileControls ? 'Mobile controls enabled' : 'Desktop controls'}</span>
        <span>{is2DGame ? 'A/D move · Space jump · E interact' : 'Drag to look · WASD move · Space jump · E interact'}</span>
      </div>
    </div>
  );
}

function Joystick() {
  const [active, setActive] = useState(false);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const baseRef = useRef<HTMLDivElement | null>(null);
  const pointerId = useRef<number | null>(null);

  const update = (clientX: number, clientY: number) => {
    const base = baseRef.current;
    if (!base) return;
    const rect = base.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    const radius = rect.width / 2 - 14;
    let dx = clientX - centerX;
    let dy = clientY - centerY;
    const distance = Math.hypot(dx, dy);
    if (distance > radius) {
      dx = (dx / distance) * radius;
      dy = (dy / distance) * radius;
    }
    setKnob({ x: dx, y: dy });
    usePlayerInput.getState().setMove(dx / radius, -dy / radius);
  };

  const release = () => {
    setActive(false);
    setKnob({ x: 0, y: 0 });
    usePlayerInput.getState().setMove(0, 0);
    pointerId.current = null;
  };

  return (
    <div
      ref={baseRef}
      onPointerDown={(event) => {
        event.preventDefault();
        pointerId.current = event.pointerId;
        (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
        setActive(true);
        update(event.clientX, event.clientY);
      }}
      onPointerMove={(event) => {
        if (!active || pointerId.current !== event.pointerId) return;
        update(event.clientX, event.clientY);
      }}
      onPointerUp={release}
      onPointerCancel={release}
      className="relative flex h-32 w-32 touch-none items-center justify-center rounded-full border border-white/15 bg-black/35 backdrop-blur"
      aria-label="Movement joystick"
    >
      <div className="absolute inset-3 rounded-full border border-white/10" />
      <div
        className="pointer-events-none h-14 w-14 rounded-full border border-white/25 bg-white/25 shadow-lg transition-transform duration-75"
        style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }}
      />
      {!active && <span className="pointer-events-none absolute bottom-2 text-[9px] uppercase tracking-wider text-white/35">Move</span>}
    </div>
  );
}
