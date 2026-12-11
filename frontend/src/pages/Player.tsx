import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Canvas } from '@react-three/fiber';
import { io, type Socket } from 'socket.io-client';
import {
  ArrowLeft,
  ArrowDown,
  ArrowUp,
  Car,
  Coins,
  Crosshair,
  Flag,
  Gauge,
  Heart,
  Laugh,
  LogOut,
  MessageSquare,
  Package,
  Pause,
  Play,
  RotateCcw,
  Send,
  ShoppingBag,
  Target,
  Timer,
  Trophy,
  Users,
  X,
  Zap,
} from 'lucide-react';
import type { PlayerNetState, SceneData, SceneObject } from '@bloxer/shared';
import { EMOTE_IDS, EMOTE_LABELS, normalizeKenneyScene, SOCKET_EVENTS, type EmoteId } from '@bloxer/shared';
import type { GameDetail, JoinResult } from '../lib/types';
import { fetchGame, joinGame, leaveGame, reportUser } from '../lib/endpoints';
import { ApiError } from '../lib/api';
import { getGraphicsPreference, getGraphicsProfile, type GraphicsQuality } from '../lib/graphics';
import { useAuthStore } from '../store/auth';
import { toast } from '../store/ui';
import { formatNumber } from '../lib/format';
import { usePlayerInput } from '../player/input';
import { GameWorld, PlayerController, RemotePlayers, WebGLContextMonitor } from '../player/World';
import { GameplayLayer } from '../player/GameplayLayer';
import { GENRES, getGameplay, isCheckpoint } from '../player/gameplay';
import { useGameRuntime, currentWeaponLabel } from '../player/runtime';
import { useControlStore } from '../store/controls';
import { playSfx, setSfxMuted } from '../player/audio';
import { Badge, Button, Modal, Select, Spinner, Textarea } from '../components/ui';
import { lockGameOrientation, unlockGameOrientation } from '../lib/gameOrientation';
import { playerState } from '../player/playerState';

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
  persistent?: boolean;
  success?: boolean;
  award?: number;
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
  const persistentCollected = useRef(new Set<string>());
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [score, setScore] = useState(0);
  const [coins, setCoins] = useState(0);
  const [round, setRound] = useState<{ startedAt: number | null; seconds?: number }>({ startedAt: null });
  const [chat, setChat] = useState<ChatEntry[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [chatOpen, setChatOpen] = useState(false);
  const [chatReport, setChatReport] = useState<ChatEntry | null>(null);
  const [chatReportReason, setChatReportReason] = useState<'inappropriate' | 'copyright' | 'scam' | 'harassment' | 'other'>('harassment');
  const [chatReportNote, setChatReportNote] = useState('');
  const [reportingChat, setReportingChat] = useState(false);
  const [emoteWheelOpen, setEmoteWheelOpen] = useState(false);
  const [scoreOpen, setScoreOpen] = useState(false);
  const [webglLost, setWebglLost] = useState(false);
  const [graphicsPreference, setGraphicsPreference] = useState<GraphicsQuality>(() => getGraphicsPreference());
  const sfxEnabled = useControlStore((state) => state.sfxEnabled);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [panel, setPanel] = useState<'inventory' | 'shop' | null>(null);

  const socketRef = useRef<Socket | null>(null);
  const sessionRef = useRef<{ gameId: string; instanceId: string } | null>(null);
  const leftRef = useRef(false);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const runtimeStatus = useGameRuntime((state) => state.status);
  const genre = useGameRuntime((state) => state.genre);
  const layout = useGameRuntime((state) => state.layout);
  const health = useGameRuntime((state) => state.health);
  const maxHealth = useGameRuntime((state) => state.maxHealth);
  const progress = useGameRuntime((state) => state.progress);
  const target = useGameRuntime((state) => state.target);
  const objectiveLabel = useGameRuntime((state) => state.objectiveLabel);
  const timeLeft = useGameRuntime((state) => state.timeLeft);
  const runtimeScore = useGameRuntime((state) => state.score);
  const runtimeCoins = useGameRuntime((state) => state.coins);
  const kills = useGameRuntime((state) => state.kills);
  const deaths = useGameRuntime((state) => state.deaths);
  const lap = useGameRuntime((state) => state.lap);
  const laps = useGameRuntime((state) => state.laps);
  const speed = useGameRuntime((state) => state.speed);
  const notice = useGameRuntime((state) => state.notice);
  const hint = useGameRuntime((state) => state.hint);
  const resources = useGameRuntime((state) => state.resources);
  const upgrades = useGameRuntime((state) => state.upgrades);
  const inventory = useGameRuntime((state) => state.inventory);
  const weapons = useGameRuntime((state) => state.weapons);
  const weaponIndex = useGameRuntime((state) => state.weaponIndex);

  const genreDef = GENRES[genre];

  useEffect(() => { setSfxMuted(!sfxEnabled); }, [sfxEnabled]);

  useEffect(() => {
    const onGraphicsChange = (event: Event) => setGraphicsPreference((event as CustomEvent<GraphicsQuality>).detail);
    window.addEventListener('bloxer:graphics-quality', onGraphicsChange);
    return () => window.removeEventListener('bloxer:graphics-quality', onGraphicsChange);
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'b' || event.repeat || event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
      setEmoteWheelOpen((open) => !open);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const doLeave = useCallback(async () => {
    if (leftRef.current) return;
    leftRef.current = true;
    const socket = socketRef.current;
    socketRef.current = null;
    socket?.removeAllListeners();
    socket?.disconnect();
    usePlayerInput.getState().reset();
    void unlockGameOrientation();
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
          const ownedShardIds = (payload.player.items ?? []).filter((item) => item.startsWith('asterfall:shard:')).map((item) => item.slice('asterfall:shard:'.length));
          persistentCollected.current = new Set(ownedShardIds);
          setCollected((current) => new Set([...current, ...ownedShardIds]));
          const shardNames = ownedShardIds.map((id) => scene?.objects.find((item) => item.id === id)?.name).filter((name): name is string => Boolean(name));
          useGameRuntime.setState((current) => ({
            score: payload.player.score,
            coins: payload.player.coins,
            progress: Math.min(current.target, ownedShardIds.length),
            inventory: Array.from(new Set([...current.inventory, ...shardNames])),
          }));
          setStatus('playing');
          setChat([
            {
              userId: 'system',
              username: 'Bloxer',
              message: `Welcome to ${payload.title}. Press Play to see your objective and controls.`,
              at: Date.now(),
              system: true,
            },
          ]);
        });

        socket.on(SOCKET_EVENTS.STATE, (payload: StatePayload) => {
          if (cancelled) return;
          setPlayers(payload.players ?? []);
          setCollected(new Set([...(payload.collected ?? []), ...persistentCollected.current]));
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
            if (payload.persistent) persistentCollected.current.add(payload.objectId);
            setCollected((current) => new Set(current).add(payload.objectId!));
          } else if (payload.type === 'door_opened' && payload.objectId) {
            setHidden((current) => new Set(current).add(payload.objectId!));
          } else if (payload.type === 'interaction_result') {
            if (payload.message) toast.info(payload.success ? 'Interaction' : 'Cannot interact', payload.message);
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

  const scene = useMemo(() => (game?.scene ? normalizeKenneyScene(game.scene) : undefined), [game?.scene]);

  useEffect(() => {
    if (!scene || !game) return;
    useGameRuntime.getState().configure(getGameplay(scene, game.category, game.slug));
  }, [scene, game]);

  // Countdown -> active play
  useEffect(() => {
    if (countdown === null) return;
    if (countdown <= 0) {
      setCountdown(null);
      useGameRuntime.getState().setStatus('playing');
      return;
    }
    const timer = window.setTimeout(() => setCountdown((value) => (value === null ? null : value - 1)), 800);
    return () => window.clearTimeout(timer);
  }, [countdown]);

  const startGame = useCallback(() => {
    void lockGameOrientation();
    useGameRuntime.getState().setStatus('paused');
    setCountdown(3);
  }, []);

  const pauseGame = useCallback(() => {
    if (useGameRuntime.getState().status === 'playing') useGameRuntime.getState().setStatus('paused');
  }, []);

  const resumeGame = useCallback(() => {
    if (useGameRuntime.getState().status === 'paused') useGameRuntime.getState().setStatus('playing');
  }, []);

  const restartGame = useCallback(() => {
    const spawn = scene?.spawn.position;
    useGameRuntime.getState().resetRound();
    useGameRuntime.getState().setStatus('paused');
    usePlayerInput.getState().setCheckpoint(spawn ?? { x: 0, y: 2, z: 0 });
    if (spawn) usePlayerInput.getState().setRespawn(spawn);
    setPanel(null);
    setCountdown(3);
  }, [scene]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((event.target as HTMLElement)?.tagName)) return;
      if (event.code === 'Escape') {
        const current = useGameRuntime.getState().status;
        if (current === 'playing') pauseGame();
        else if (current === 'paused') resumeGame();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pauseGame, resumeGame]);

  const sendChat = (event: React.FormEvent) => {
    event.preventDefault();
    const message = chatInput.trim().slice(0, 200);
    if (!message || !socketRef.current) return;
    socketRef.current.emit(SOCKET_EVENTS.CHAT, message);
    setChatInput('');
  };

  const submitChatReport = async () => {
    if (!chatReport || chatReport.userId === 'system') return;
    setReportingChat(true);
    try {
      const description = [`In-game message from @${chatReport.username}: “${chatReport.message}”`, chatReportNote.trim()].filter(Boolean).join('\n').slice(0, 1000);
      await reportUser(chatReport.userId, chatReportReason, description);
      toast.success('Chat report submitted', 'Moderators can review the reported message and player.');
      setChatReport(null); setChatReportNote('');
    } catch (err) { toast.error('Could not submit chat report', err instanceof Error ? err.message : undefined); }
    finally { setReportingChat(false); }
  };

  const triggerEmote = (emoteId: EmoteId) => {
    socketRef.current?.emit(SOCKET_EVENTS.EMOTE, { emoteId });
    setEmoteWheelOpen(false);
  };

  const collect = useCallback((objectId: string) => {
    socketRef.current?.emit(SOCKET_EVENTS.EVENT, { type: 'collect', objectId });
    setCollected((current) => new Set(current).add(objectId));
    const object = scene?.objects.find((item) => item.id === objectId);
    if (!object) return;
    const runtime = useGameRuntime.getState();
    if (isCheckpoint(object)) {
      runtime.notify('Checkpoint secured', 'success');
      return;
    }
    const points = object.points ?? 10;
    runtime.addCoins(1);
    runtime.addScore(points);
    runtime.addProgress(1);
    if (object.tag === 'key') runtime.addInventory(object.name);
    runtime.notify(`+${points} · ${object.name}`, 'success');
    playSfx('coin');
    if (runtime.objectiveKind === 'collect' && runtime.progress >= runtime.target) {
      runtime.win();
      playSfx('win');
    }
  }, [scene]);

  const interact = useCallback((object: SceneObject) => {
    const runtime = useGameRuntime.getState();
    const info = object.interact;
    const completeTask = () => {
      runtime.addTask();
      if (runtime.objectiveKind === 'tasks' && runtime.tasksDone >= runtime.target) {
        runtime.addProgress(runtime.target);
        runtime.win();
        playSfx('win');
      }
    };
    if (!info) {
      runtime.notify(`${object.name} is not interactive yet`, 'info');
      return;
    }
    socketRef.current?.emit(SOCKET_EVENTS.EVENT, { type: 'interact', objectId: object.id });
    switch (info.type) {
      case 'resource': {
        if (info.resource === 'ammo') {
          runtime.refillAmmo();
          runtime.reload();
          runtime.notify('Ammunition restocked', 'success');
        } else {
          runtime.addResource(info.resource ?? 'resource', info.amount ?? 1);
          runtime.notify(`+${info.amount ?? 1} ${info.resource ?? 'resource'}`, 'success');
        }
        runtime.addScore(10);
        completeTask();
        break;
      }
      case 'craft': {
        const need = info.amount ?? 5;
        const have = runtime.resources.wood ?? 0;
        if (have < need) {
          runtime.notify(`Need ${need - have} more wood`, 'danger');
          playSfx('error');
          return;
        }
        runtime.addResource('wood', -need);
        runtime.addScore(150);
        runtime.addProgress(runtime.target);
        runtime.notify('Campfire built — objective complete!', 'success');
        playSfx('win');
        runtime.win();
        break;
      }
      case 'shop': {
        const cost = info.cost ?? 10;
        if (!runtime.addCoins(-cost)) {
          runtime.notify(`Need ${cost} Blox`, 'danger');
          playSfx('error');
          return;
        }
        runtime.heal(Math.round(runtime.maxHealth * 0.4));
        runtime.addResource(info.resource ?? 'supplies', info.amount ?? 1);
        runtime.notify('Purchase complete', 'success');
        playSfx('purchase');
        completeTask();
        break;
      }
      case 'upgrade': {
        const cost = info.cost ?? 25;
        if (!runtime.addUpgrade(object.id, cost)) {
          runtime.notify(runtime.upgrades.includes(object.id) ? 'Already upgraded' : `Need ${cost} Blox`, 'danger');
          playSfx('error');
          return;
        }
        runtime.notify(`${object.name} upgraded`, 'success');
        playSfx('purchase');
        completeTask();
        break;
      }
      case 'build': {
        const amount = info.amount ?? 1;
        runtime.addBuild();
        runtime.addProgress(amount);
        runtime.addScore(30);
        runtime.addInventory('Build Block');
        runtime.notify('Block placed', 'success');
        playSfx('interact');
        if (runtime.objectiveKind === 'build' && runtime.progress >= runtime.target) {
          runtime.win();
          playSfx('win');
        }
        break;
      }
      case 'button': {
        runtime.addCoins(5);
        runtime.addScore(50);
        runtime.addProgress(1);
        runtime.notify(info.dialogue ?? 'Task complete +5 Blox', 'success');
        playSfx('purchase');
        completeTask();
        break;
      }
      case 'door':
        runtime.notify(`${object.name} opened`, 'success');
        playSfx('interact');
        break;
      default:
        runtime.notify(`${object.name}`, 'info');
        playSfx('interact');
    }
  }, []);

  const finish = useCallback(() => {
    const runtime = useGameRuntime.getState();
    if (runtime.status === 'won') return;
    runtime.addScore(500);
    runtime.notify('Objective complete!', 'success');
    runtime.win();
    playSfx('win');
    toast.success('You won!', 'Objective complete — restart for another run.');
  }, []);

  const buyHeal = () => {
    const runtime = useGameRuntime.getState();
    if (runtime.addCoins(-10)) {
      runtime.heal(Math.round(runtime.maxHealth * 0.5));
      playSfx('purchase');
    }
  };
  const buyAmmo = () => {
    const runtime = useGameRuntime.getState();
    if (runtime.addCoins(-5)) {
      runtime.refillAmmo();
      runtime.reload();
      playSfx('purchase');
    }
  };

  const self = useMemo(() => players.find((player) => player.userId === selfId), [players, selfId]);
  const sortedPlayers = useMemo(() => [...players].sort((a, b) => b.score - a.score), [players]);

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
        <div className="flex h-14 w-14 items-center justify-center rounded-lg bg-danger/15 text-red-300">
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
  const matchesMobile = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;
  const showIntro = runtimeStatus === 'intro';
  const showResults = runtimeStatus === 'won' || runtimeStatus === 'lost' || runtimeStatus === 'dead';
  const showPaused = runtimeStatus === 'paused' && countdown === null;
  const objectiveRatio = target > 0 ? Math.min(1, progress / target) : 0;
  const activeWeapon = weapons[weaponIndex];

  const resultsTitle = runtimeStatus === 'won' ? 'Victory' : runtimeStatus === 'dead' ? 'You were defeated' : 'Game over';

  return (
    <div className="game-shell fixed inset-0 overflow-hidden bg-ink-950">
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
          <GameplayLayer scene={scene} socket={socketRef.current} />
          <RemotePlayers players={players} selfId={selfId} />
          <PlayerController
            scene={scene}
            socket={socketRef.current}
            selfId={selfId}
            avatarConfig={players.find((player) => player.userId === selfId)?.avatarConfig ?? user?.avatarConfig}
            serverPosition={players.find((player) => player.userId === selfId)?.position}
            emoteId={players.find((player) => player.userId === selfId)?.emoteId}
            collected={collected}
            onCollect={collect}
            onInteract={interact}
            onFinish={finish}
          />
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

      {/* Touch camera look zone (excludes controls which render above it) */}
      {runtimeStatus === 'playing' && (
        <LookZone />
      )}
      {runtimeStatus === 'playing' && game?.slug === 'asterfall-open-world' && <AsterfallMinimap />}

      {/* Top HUD */}
      <div className="pointer-events-none absolute inset-x-0 top-0 safe-top z-20">
        <div className="flex items-start justify-between gap-2 p-3">
          <div className="pointer-events-auto flex items-center gap-2">
            <Button variant="secondary" size="sm" onClick={() => void leaveAndExit()} icon={<ArrowLeft className="h-4 w-4" />}>
              <span className="hidden sm:inline">Leave</span>
            </Button>
            {game && (
              <div className="flex items-center gap-2 rounded-md border border-white/10 bg-black/45 px-3 py-1.5 backdrop-blur">
                <span className="max-w-[120px] truncate text-sm font-semibold sm:max-w-[240px]">{game.title}</span>
                <Badge tone="accent">{genreDef.label}</Badge>
              </div>
            )}
          </div>

          <div className="pointer-events-auto flex items-center gap-1">
            <div className="flex items-center gap-1 rounded-md border border-white/10 bg-black/45 px-2 py-1 text-xs font-semibold text-gold backdrop-blur sm:gap-1.5 sm:px-2.5 sm:py-1.5 sm:text-sm">
              <Coins className="h-3.5 w-3.5 sm:h-4 sm:w-4" /> {formatNumber(runtimeCoins || coins)}
            </div>
            <div className="flex items-center gap-1.5 rounded-md border border-white/10 bg-black/45 px-2.5 py-1.5 text-sm font-semibold text-white backdrop-blur">
              <Trophy className="h-4 w-4 text-gold" /> {formatNumber(runtimeScore || score)}
            </div>
            <button
              onClick={() => setScoreOpen((value) => !value)}
              className="hidden items-center gap-1.5 rounded-md border border-white/10 bg-black/45 px-2.5 py-1.5 text-sm font-semibold text-white/80 backdrop-blur hover:text-white sm:flex"
              aria-label="Player list"
            >
              <Users className="h-4 w-4" /> {players.length}
            </button>
            <Button variant="secondary" size="sm" onClick={pauseGame} icon={<Pause className="h-4 w-4" />}>
              <span className="hidden sm:inline">Pause</span>
            </Button>
            <Button className="hidden sm:inline-flex" variant="secondary" size="sm" onClick={() => void leaveAndExit()} icon={<LogOut className="h-4 w-4" />}>
              <span className="hidden sm:inline">Exit</span>
            </Button>
          </div>
        </div>

        {scoreOpen && (
          <div className="pointer-events-auto absolute right-3 top-16 w-64 rounded-lg border border-white/10 bg-black/70 p-2 shadow-float backdrop-blur">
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

        {/* Objective / vitals strip */}
        {status === 'playing' && (
          <div className="mt-1 flex flex-wrap items-center gap-2 px-3">
            <div className="pointer-events-none flex min-w-[180px] max-w-xs flex-1 flex-col gap-1 rounded-md border border-white/10 bg-black/45 px-3 py-2 backdrop-blur">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-white/50">
                <Target className="h-3.5 w-3.5" /> {objectiveLabel}
              </div>
              <div className="flex items-center gap-2 text-xs text-white/80">
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/15">
                  <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${objectiveRatio * 100}%` }} />
                </div>
                <span className="tabular-nums">{Math.min(progress, target)}/{target}</span>
              </div>
            </div>

            <div className="pointer-events-none flex items-center gap-2 rounded-md border border-white/10 bg-black/45 px-3 py-2 backdrop-blur">
              <Heart className="h-4 w-4 text-rose-400" />
              <div className="h-1.5 w-20 overflow-hidden rounded-full bg-white/15">
                <div className="h-full rounded-full bg-rose-400 transition-all" style={{ width: `${Math.max(0, Math.min(100, (health / Math.max(1, maxHealth)) * 100))}%` }} />
              </div>
              <span className="text-xs font-semibold tabular-nums">{Math.round(health)}</span>
            </div>

            {timeLeft !== null && (
              <div className={`pointer-events-none flex items-center gap-1.5 rounded-md border px-3 py-2 text-xs font-semibold backdrop-blur ${timeLeft < 30 ? 'border-rose-500/50 bg-rose-500/20 text-rose-200' : 'border-white/10 bg-black/45 text-white/80'}`}>
                <Timer className="h-4 w-4" /> {Math.max(0, Math.ceil(timeLeft))}s
              </div>
            )}

            {genre === 'racing' && (
              <div className="pointer-events-none flex items-center gap-1.5 rounded-md border border-white/10 bg-black/45 px-3 py-2 text-xs font-semibold text-white/80 backdrop-blur">
                <Gauge className="h-4 w-4 text-aqua" /> {Math.round(speed * 3.6)} km/h · Lap {lap}/{laps}
              </div>
            )}

            {layout === 'shooter' && activeWeapon && (
              <div className="pointer-events-none flex items-center gap-1.5 rounded-md border border-white/10 bg-black/45 px-3 py-2 text-xs font-semibold text-white/80 backdrop-blur">
                <Crosshair className="h-4 w-4 text-aqua" /> {currentWeaponLabel(useGameRuntime.getState())} · {activeWeapon.ammo}/{activeWeapon.reserve}
              </div>
            )}

            {(kills > 0 || deaths > 0) && (
              <div className="pointer-events-none rounded-md border border-white/10 bg-black/45 px-3 py-2 text-xs font-semibold text-white/70 backdrop-blur">
                K {kills} · D {deaths}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Interaction hint + transient notice */}
      {status === 'playing' && runtimeStatus === 'playing' && hint && (
        <div className="pointer-events-none absolute bottom-28 left-1/2 z-20 -translate-x-1/2 rounded-full border border-white/15 bg-black/60 px-3 py-1.5 text-xs font-medium text-white/85 backdrop-blur">
          {hint}
        </div>
      )}
      {notice && runtimeStatus === 'playing' && (
        <div
          key={notice.at}
          className={`pointer-events-none absolute left-1/2 top-24 z-20 -translate-x-1/2 rounded-full px-3 py-1 text-xs font-semibold backdrop-blur ${
            notice.tone === 'success' ? 'bg-emerald-500/25 text-emerald-100' : notice.tone === 'danger' ? 'bg-rose-500/25 text-rose-100' : 'bg-black/55 text-white/80'
          }`}
        >
          {notice.text}
        </div>
      )}

      {runtimeStatus === 'playing' && maxHealth > 0 && health / maxHealth < 0.35 && (
        <div className="pointer-events-none absolute inset-0 z-10 animate-pulse shadow-[inset_0_0_140px_rgba(244,63,94,0.45)]" />
      )}

      {/* Crosshair */}
      {!is2DGame && (layout === 'shooter') && (
        <div className="pointer-events-none absolute left-1/2 top-1/2 z-10 -translate-x-1/2 -translate-y-1/2 text-white/45">
          <Crosshair className="h-5 w-5" />
        </div>
      )}

      {/* Desktop chat */}
      <div className="pointer-events-none absolute bottom-4 left-4 z-20 hidden w-80 md:block">
        <div className="pointer-events-auto">
          <div className="mb-1.5 flex items-center justify-between rounded-t-md border border-b-0 border-white/10 bg-black/50 px-3 py-1.5 text-xs font-semibold text-white/55 backdrop-blur">
            <span className="flex items-center gap-1.5"><MessageSquare className="h-3.5 w-3.5" /> Chat</span>
          </div>
          <div className="h-32 overflow-y-auto border border-white/10 bg-black/40 p-2 text-xs thin-scroll backdrop-blur">
            {chat.map((entry, index) => <ChatLine key={`${entry.at}-${index}`} entry={entry} canReport={!entry.system && entry.userId !== user?.id} onReport={() => setChatReport(entry)} />)}
            <div ref={chatEndRef} />
          </div>
          <form onSubmit={sendChat} className="flex gap-1.5 rounded-b-md border border-t-0 border-white/10 bg-black/50 p-1.5 backdrop-blur">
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

      {/* Genre-specific mobile controls */}
      {status === 'playing' && runtimeStatus === 'playing' && scene?.world.mobileControls && (
        <MobileControls
          layout={layout}
          is2DGame={is2DGame}
          onChat={() => setChatOpen(true)}
          onEmotes={() => setEmoteWheelOpen((open) => !open)}
          onPanel={() => setPanel((value) => (value ? null : 'shop'))}
          weaponCount={weapons.length}
        />
      )}

      {status === 'playing' && <EmoteWheel open={emoteWheelOpen} emotes={user?.equippedEmotes ?? []} onToggle={() => setEmoteWheelOpen((open) => !open)} onClose={() => setEmoteWheelOpen(false)} onSelect={triggerEmote} />}

      {/* Panels */}
      {panel && (
        <div className="absolute inset-0 z-30 flex items-end justify-center bg-black/50 p-0 backdrop-blur-sm md:items-center" onClick={() => setPanel(null)}>
          <div className="max-h-[80vh] w-full max-w-md overflow-y-auto rounded-t-lg border border-white/10 bg-ink-900 p-4 md:rounded-lg" onClick={(event) => event.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-sm font-semibold">
                {panel === 'inventory' ? <Package className="h-4 w-4" /> : <ShoppingBag className="h-4 w-4" />}
                {panel === 'inventory' ? 'Inventory' : 'Shop & Upgrades'}
              </h3>
              <button onClick={() => setPanel(null)} aria-label="Close"><X className="h-5 w-5 text-white/50" /></button>
            </div>
            <div className="mb-3 grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-md bg-white/[0.05] px-3 py-2 text-gold">Blox <span className="float-right font-semibold">{formatNumber(runtimeCoins)}</span></div>
              <div className="rounded-md bg-white/[0.05] px-3 py-2 text-white/80">Health <span className="float-right font-semibold">{Math.round(health)}/{maxHealth}</span></div>
            </div>
            {panel === 'shop' && (
              <div className="mb-3 space-y-2">
                <button onClick={buyHeal} disabled={runtimeCoins < 10} className="flex w-full items-center justify-between rounded-md border border-white/10 bg-white/[0.04] px-3 py-2 text-sm disabled:opacity-40">
                  <span className="flex items-center gap-2"><Heart className="h-4 w-4 text-rose-400" /> Health pack</span><span className="text-gold">10 Blox</span>
                </button>
                <button onClick={buyAmmo} disabled={runtimeCoins < 5} className="flex w-full items-center justify-between rounded-md border border-white/10 bg-white/[0.04] px-3 py-2 text-sm disabled:opacity-40">
                  <span className="flex items-center gap-2"><Crosshair className="h-4 w-4 text-aqua" /> Ammo refill</span><span className="text-gold">5 Blox</span>
                </button>
              </div>
            )}
            <div className="space-y-3 text-xs">
              <div>
                <p className="mb-1 font-semibold uppercase tracking-wide text-white/40">Resources</p>
                <div className="flex flex-wrap gap-1.5">
                  {Object.entries(resources).length === 0 && <span className="text-white/35">Nothing gathered yet.</span>}
                  {Object.entries(resources).map(([name, amount]) => (
                    <span key={name} className="rounded-full bg-white/[0.06] px-2 py-0.5 text-white/75">{name}: {amount}</span>
                  ))}
                </div>
              </div>
              <div>
                <p className="mb-1 font-semibold uppercase tracking-wide text-white/40">Weapons</p>
                {weapons.length === 0 && <span className="text-white/35">No weapons.</span>}
                {weapons.map((weapon, index) => (
                  <button key={weapon.name} onClick={() => useGameRuntime.getState().selectWeapon(index)} className={`mb-1 flex w-full items-center justify-between rounded-md px-2 py-1.5 ${index === weaponIndex ? 'bg-accent/25 text-white' : 'bg-white/[0.04] text-white/70'}`}>
                    <span>{weapon.name}</span><span className="tabular-nums">{weapon.ammo}/{weapon.reserve}</span>
                  </button>
                ))}
              </div>
              <div>
                <p className="mb-1 font-semibold uppercase tracking-wide text-white/40">Upgrades</p>
                <div className="flex flex-wrap gap-1.5">
                  {upgrades.length === 0 && <span className="text-white/35">No upgrades yet.</span>}
                  {upgrades.map((name) => <span key={name} className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-emerald-100">{name}</span>)}
                </div>
              </div>
              <div>
                <p className="mb-1 font-semibold uppercase tracking-wide text-white/40">Inventory</p>
                <div className="flex flex-wrap gap-1.5">
                  {inventory.length === 0 && <span className="text-white/35">Empty.</span>}
                  {inventory.map((name) => <span key={name} className="rounded-full bg-white/[0.06] px-2 py-0.5 text-white/75">{name}</span>)}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Intro */}
      {showIntro && scene && (
        <div className="absolute inset-0 z-30 flex items-center justify-center overflow-y-auto bg-black/75 p-3 backdrop-blur-sm sm:p-4">
          <div
            className="my-auto flex w-full max-w-lg flex-col overflow-hidden rounded-lg border border-white/10 bg-ink-900 p-4 shadow-float sm:p-5"
            style={{ maxHeight: 'calc(100dvh - var(--safe-top) - var(--safe-bottom) - 1.5rem)' }}
          >
            <div className="mb-1 flex items-center gap-2">
              <Badge tone="accent">{genreDef.label}</Badge>
              <span className="text-xs text-white/40">{game?.title}</span>
            </div>
            <h1 className="text-xl font-bold">{game?.title}</h1>
            <p className="mt-1 text-sm text-white/55">{genreDef.summary}</p>
            <div className="mt-3 rounded-md border border-accent/30 bg-accent/10 px-3 py-2 text-sm">
              <span className="flex items-center gap-1.5 font-semibold text-accent-200"><Target className="h-4 w-4" /> {objectiveLabel}</span>
              <span className="mt-0.5 block text-xs text-white/50">Target: {target}{genre === 'racing' ? ` · ${laps} laps` : ''}</span>
            </div>
            <div className="mt-3 grid min-h-0 grid-cols-2 gap-3 overflow-y-auto text-xs">
              <div>
                <p className="mb-1 font-semibold uppercase tracking-wide text-white/35">Desktop</p>
                <ul className="space-y-0.5 text-white/65">{genreDef.desktop.map((line) => <li key={line}>{line}</li>)}</ul>
              </div>
              <div>
                <p className="mb-1 font-semibold uppercase tracking-wide text-white/35">Mobile</p>
                <ul className="space-y-0.5 text-white/65">{genreDef.mobile.map((line) => <li key={line}>{line}</li>)}</ul>
              </div>
            </div>
            <div className="mt-3 flex shrink-0 gap-2 border-t border-white/[0.07] pt-3">
              <Button className="flex-1" onClick={startGame} icon={<Play className="h-4 w-4" />}>Play</Button>
              <Button variant="secondary" onClick={() => void leaveAndExit()} icon={<ArrowLeft className="h-4 w-4" />}>Back</Button>
            </div>
          </div>
        </div>
      )}

      {/* Countdown */}
      {countdown !== null && (
        <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-black/40">
          <span key={countdown} className="animate-pulse text-7xl font-black text-white drop-shadow-lg">{countdown > 0 ? countdown : 'GO'}</span>
        </div>
      )}

      {/* Pause */}
      {showPaused && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-lg border border-white/10 bg-ink-900 p-5 text-center">
            <Pause className="mx-auto h-8 w-8 text-white/80" />
            <h2 className="mt-2 text-lg font-bold">Paused</h2>
            <p className="mt-1 text-xs text-white/45">{objectiveLabel}</p>
            <div className="mt-4 space-y-2">
              <Button className="w-full" onClick={resumeGame} icon={<Play className="h-4 w-4" />}>Resume</Button>
              <Button variant="secondary" className="w-full" onClick={restartGame} icon={<RotateCcw className="h-4 w-4" />}>Restart</Button>
              <Button variant="ghost" className="w-full" onClick={() => void leaveAndExit()}>Leave game</Button>
            </div>
          </div>
        </div>
      )}

      {/* Results */}
      {showResults && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-lg border border-white/10 bg-ink-900 p-5 text-center">
            <Trophy className={`mx-auto h-9 w-9 ${runtimeStatus === 'won' ? 'text-gold' : 'text-rose-400'}`} />
            <h2 className="mt-2 text-xl font-bold">{resultsTitle}</h2>
            <p className="mt-1 text-sm text-white/50">{runtimeStatus === 'won' ? 'Objective complete.' : 'Try again to beat your score.'}</p>
            <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-md bg-white/[0.05] px-3 py-2">Score <span className="float-right font-semibold text-gold">{formatNumber(runtimeScore)}</span></div>
              <div className="rounded-md bg-white/[0.05] px-3 py-2">Blox <span className="float-right font-semibold text-gold">{formatNumber(runtimeCoins)}</span></div>
              <div className="rounded-md bg-white/[0.05] px-3 py-2">Kills <span className="float-right font-semibold">{kills}</span></div>
              <div className="rounded-md bg-white/[0.05] px-3 py-2">Deaths <span className="float-right font-semibold">{deaths}</span></div>
            </div>
            <div className="mt-4 flex gap-2">
              <Button className="flex-1" onClick={restartGame} icon={<RotateCcw className="h-4 w-4" />}>Play again</Button>
              <Button variant="secondary" onClick={() => void leaveAndExit()}>Lobby</Button>
            </div>
          </div>
        </div>
      )}

      {/* Mobile chat drawer */}
      {chatOpen && (
        <div className="absolute inset-0 z-40 flex flex-col justify-end bg-black/50 backdrop-blur-sm md:hidden" onClick={() => setChatOpen(false)}>
          <div className="max-h-[70vh] rounded-t-lg border-t border-white/10 bg-ink-900 p-3" onClick={(event) => event.stopPropagation()}>
            <div className="mb-2 flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-sm font-semibold"><MessageSquare className="h-4 w-4" /> Chat</span>
              <button onClick={() => setChatOpen(false)} aria-label="Close chat"><X className="h-5 w-5 text-white/50" /></button>
            </div>
            <div className="mb-2 h-52 overflow-y-auto rounded-md bg-black/30 p-2 text-xs thin-scroll">
              {chat.map((entry, index) => <ChatLine key={`${entry.at}-${index}`} entry={entry} canReport={!entry.system && entry.userId !== user?.id} onReport={() => setChatReport(entry)} />)}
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
        <div className="pointer-events-auto absolute bottom-1 left-1/2 z-20 hidden -translate-x-1/2 text-[10px] text-white/25 md:block">
          <Link to={`/game/${game.slug}`} className="hover:text-white/60">
            {game.title} by {game.creator.displayName}
          </Link>
          {user && <span className="ml-2">· {self ? `@${self.username}` : `@${user.username}`}</span>}
        </div>
      )}

      {status === 'connecting' && scene && (
        <div className="pointer-events-none absolute inset-0 z-40 flex items-center justify-center bg-black/40">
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

      <div className="pointer-events-none absolute left-3 top-1/2 z-10 hidden -translate-y-1/2 flex-col gap-1 text-[10px] text-white/25 lg:flex">
        <span className="flex items-center gap-1"><Flag className="h-3 w-3" /> {matchesMobile ? 'Touch controls' : 'Keyboard + mouse'}</span>
        <span>{genreDef.desktop.slice(0, 3).join(' · ')}</span>
      </div>
      <Modal open={Boolean(chatReport)} onClose={() => setChatReport(null)} title="Report chat message" description={chatReport ? `Report @${chatReport.username} for a message in ${game?.title ?? 'this game'}.` : undefined} footer={<><Button variant="ghost" onClick={() => setChatReport(null)}>Cancel</Button><Button loading={reportingChat} onClick={() => void submitChatReport()}>Submit report</Button></>}>
        {chatReport && <div className="space-y-3"><blockquote className="rounded-lg border border-white/10 bg-white/[.03] p-3 text-sm text-white/65">“{chatReport.message}”</blockquote><label className="block space-y-1 text-xs font-medium text-white/60"><span>Reason</span><Select value={chatReportReason} onChange={(event) => setChatReportReason(event.target.value as typeof chatReportReason)}><option value="harassment">Harassment</option><option value="inappropriate">Inappropriate content</option><option value="scam">Scam or spam</option><option value="copyright">Copyright</option><option value="other">Other</option></Select></label><label className="block space-y-1 text-xs font-medium text-white/60"><span>Additional details</span><Textarea rows={3} maxLength={700} value={chatReportNote} onChange={(event) => setChatReportNote(event.target.value)} placeholder="Add context for the moderators" /></label></div>}
      </Modal>
    </div>
  );
}

function ChatLine({ entry, canReport, onReport }: { entry: ChatEntry; canReport: boolean; onReport: () => void }) {
  return <div className="group mb-1 flex items-start gap-1 break-words leading-relaxed">
    <span className="min-w-0 flex-1"><span className={entry.system ? 'text-aqua' : 'font-semibold text-accent-300'}>{entry.username}</span><span className="text-white/70"> {entry.message}</span></span>
    {canReport && <button type="button" aria-label={`Report ${entry.username}'s message`} title="Report message" onClick={onReport} className="shrink-0 rounded px-1 text-white/30 opacity-100 hover:text-rose-300 sm:opacity-0 sm:group-hover:opacity-100"><Flag className="h-3 w-3" /></button>}
  </div>;
}

function LookZone() {
  const pointers = useRef(new Map<number, { x: number; y: number }>());

  return (
    <div
      className="game-touch-overlay game-look-zone pointer-events-auto absolute inset-y-0 left-1/2 right-0 z-10 select-none"
      onPointerDown={(event) => {
        if (event.pointerType === 'mouse') return;
        event.preventDefault();
        event.stopPropagation();
        pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
        try { (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId); } catch { /* no capture */ }
      }}
      onPointerMove={(event) => {
        const previous = pointers.current.get(event.pointerId);
        if (!previous) return;
        event.preventDefault();
        const dx = event.clientX - previous.x;
        const dy = event.clientY - previous.y;
        pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
        if (dx || dy) usePlayerInput.getState().addLook(dx, dy);
      }}
      onPointerUp={(event) => { pointers.current.delete(event.pointerId); }}
      onPointerCancel={(event) => { pointers.current.delete(event.pointerId); }}
      onLostPointerCapture={(event) => { pointers.current.delete(event.pointerId); }}
      onContextMenu={(event) => event.preventDefault()}
      aria-hidden
    />
  );
}

function AsterfallMinimap() {
  const [position, setPosition] = useState({ x: playerState.x, z: playerState.z });
  useEffect(() => {
    const timer = window.setInterval(() => setPosition({ x: playerState.x, z: playerState.z }), 220);
    return () => window.clearInterval(timer);
  }, []);
  const toMap = (x: number, z: number) => ({ x: 8 + ((x + 500) / 1000) * 84, y: 92 - ((z + 500) / 1000) * 84 });
  const landmarks = [
    ['Town', -150, 5], ['Reed Bridge', 40, -105], ['Whispering Pines', -16, 166],
    ['Moon Lake', 132, 135], ['Willowstead', 220, -180], ['Archive', 166, -42], ['Eaglewatch', 278, 283],
  ] as const;
  const player = toMap(position.x, position.z);
  return (
    <div className="pointer-events-none absolute right-3 top-[5.4rem] z-20 h-24 w-24 overflow-hidden rounded-xl border border-white/15 bg-slate-950/65 p-1 shadow-lg backdrop-blur sm:h-36 sm:w-36" aria-label="Asterfall valley map">
      <svg viewBox="0 0 100 100" className="h-full w-full">
        <path d="M7 28 C24 35 15 49 39 52 S53 62 71 57 S78 71 96 74" fill="none" stroke="#79a786" strokeWidth="1.5" strokeDasharray="2 2" />
        <path d="M46 3 C39 24 42 39 40 55 S38 80 44 97" fill="none" stroke="#4cc4d6" strokeWidth="3" opacity=".78" />
        <circle cx="61" cy="38" r="5" fill="#4cc4d6" opacity=".7" />
        {landmarks.map(([name, x, z]) => {
          const point = toMap(x, z);
          return <g key={name}><circle cx={point.x} cy={point.y} r="1.8" fill="#f3d98c" /><title>{name}</title></g>;
        })}
        <g transform={`translate(${player.x} ${player.y})`}>
          <circle r="3.3" fill="#f8fafc" opacity=".25" />
          <path d="M0 -3.3 L2.4 2.6 L0 1.4 L-2.4 2.6 Z" fill="#fff" stroke="#0f172a" strokeWidth=".7" />
        </g>
      </svg>
      <span className="absolute bottom-1 left-2 text-[8px] font-semibold uppercase tracking-widest text-white/70">Asterfall</span>
    </div>
  );
}

function MobileControls({
  layout,
  is2DGame,
  onChat,
  onEmotes,
  onPanel,
  weaponCount,
}: {
  layout: 'platformer' | 'shooter' | 'racing' | 'adventure' | 'builder';
  is2DGame: boolean;
  onChat: () => void;
  onEmotes: () => void;
  onPanel: () => void;
  weaponCount: number;
}) {
  const joystickSize = useControlStore((state) => state.joystickSize);
  const controlOpacity = useControlStore((state) => state.controlOpacity);
  const leftHanded = useControlStore((state) => state.leftHanded);
  const input = usePlayerInput.getState();
  const cycleWeapon = () => input.selectWeapon((useGameRuntime.getState().weaponIndex + 1) % Math.max(1, weaponCount));
  const racing = layout === 'racing';

  return (
    <div className={`game-touch-overlay pointer-events-none absolute inset-x-0 bottom-0 z-30 flex items-end justify-between gap-2 p-2 pb-[calc(.5rem+var(--safe-bottom))] ${leftHanded ? 'flex-row-reverse' : ''}`}>
      <Joystick size={joystickSize} opacity={controlOpacity} racing={racing} />

      <div className="flex max-w-[58vw] flex-col items-end gap-1.5" style={{ opacity: controlOpacity }}>
        <div className="flex items-center gap-2">
          <ActionButton label="Chat" onPress={onChat} small><MessageSquare className="h-5 w-5" /></ActionButton>
          <ActionButton label="Emotes" onPress={onEmotes} small><Laugh className="h-5 w-5" /></ActionButton>
          {layout === 'builder' && <ActionButton label="Shop" onPress={onPanel} small><ShoppingBag className="h-5 w-5" /></ActionButton>}
          {layout === 'racing' && <ActionButton label="Camera" onPress={() => usePlayerInput.getState().toggleCamera()} small><Car className="h-5 w-5" /></ActionButton>}
        </div>

        <div className="flex flex-wrap items-end justify-end gap-2">
          {layout === 'platformer' && (
            <>
              <ActionButton label="Crouch" onPress={() => usePlayerInput.getState().setCrouch(true)} onRelease={() => usePlayerInput.getState().setCrouch(false)} small><ArrowDown className="h-5 w-5" /></ActionButton>
              <ActionButton label="Jump" onPress={() => usePlayerInput.getState().setJump(true)} primary><ArrowUp className="h-5 w-5" /></ActionButton>
            </>
          )}

          {layout === 'shooter' && (
            <>
              <ActionButton label="Reload" onPress={() => usePlayerInput.getState().setReload(true)} small><RotateCcw className="h-5 w-5" /></ActionButton>
              <ActionButton label="Weapons" onPress={cycleWeapon} small><Package className="h-5 w-5" /></ActionButton>
              <ActionButton label="Crouch" onPress={() => usePlayerInput.getState().setCrouch(true)} onRelease={() => usePlayerInput.getState().setCrouch(false)} small><ArrowDown className="h-4 w-4" /></ActionButton>
              <ActionButton label="Jump" onPress={() => usePlayerInput.getState().setJump(true)} small><ArrowUp className="h-4 w-4" /></ActionButton>
              <ActionButton label="Aim" onPress={() => usePlayerInput.getState().setAim(true)} onRelease={() => usePlayerInput.getState().setAim(false)} small><Crosshair className="h-5 w-5" /></ActionButton>
              <ActionButton
                label="Fire"
                onPress={() => usePlayerInput.getState().setFire(true)}
                onRelease={() => usePlayerInput.getState().setFire(false)}
                primary
              >
                <Crosshair className="h-6 w-6" />
              </ActionButton>
            </>
          )}

          {layout === 'racing' && (
            <>
              <ActionButton label="Handbrake" onPress={() => usePlayerInput.getState().setHandbrake(true)} onRelease={() => usePlayerInput.getState().setHandbrake(false)} small><Pause className="h-4 w-4" /></ActionButton>
              <ActionButton label="Brake" onPress={() => usePlayerInput.getState().setBrake(true)} onRelease={() => usePlayerInput.getState().setBrake(false)} small><span className="text-[10px] font-bold">Brake</span></ActionButton>
              <ActionButton
                label="Accelerate"
                onPress={() => usePlayerInput.getState().setThrottle(1)}
                onRelease={() => usePlayerInput.getState().setThrottle(0)}
                primary
              >
                <Gauge className="h-6 w-6" />
              </ActionButton>
            </>
          )}

          {layout === 'adventure' && (
            <>
              <ActionButton label="Interact" onPress={() => usePlayerInput.getState().setInteract(true)} small><Zap className="h-5 w-5" /></ActionButton>
              <ActionButton label="Inventory" onPress={onPanel} small><Package className="h-5 w-5" /></ActionButton>
              <ActionButton
                label="Attack"
                onPress={() => usePlayerInput.getState().setFire(true)}
                onRelease={() => usePlayerInput.getState().setFire(false)}
                small
              >
                <Zap className="h-5 w-5" />
              </ActionButton>
              <ActionButton label="Crouch" onPress={() => usePlayerInput.getState().setCrouch(true)} onRelease={() => usePlayerInput.getState().setCrouch(false)} small><ArrowDown className="h-5 w-5" /></ActionButton>
              <ActionButton label="Jump" onPress={() => usePlayerInput.getState().setJump(true)} primary><ArrowUp className="h-5 w-5" /></ActionButton>
            </>
          )}

          {layout === 'builder' && (
            <>
              <ActionButton label="Interact" onPress={() => usePlayerInput.getState().setInteract(true)} primary><Zap className="h-6 w-6" /></ActionButton>
              <ActionButton label="Crouch" onPress={() => usePlayerInput.getState().setCrouch(true)} onRelease={() => usePlayerInput.getState().setCrouch(false)} small><ArrowDown className="h-4 w-4" /></ActionButton>
              <ActionButton label="Jump" onPress={() => usePlayerInput.getState().setJump(true)} small><ArrowUp className="h-4 w-4" /></ActionButton>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function ActionButton({
  children,
  label,
  onPress,
  onRelease,
  primary = false,
  small = false,
}: {
  children: React.ReactNode;
  label: string;
  onPress: () => void;
  onRelease?: () => void;
  primary?: boolean;
  small?: boolean;
}) {
  const pointerId = useRef<number | null>(null);
  const release = (event?: React.PointerEvent<HTMLButtonElement>) => {
    if (event && pointerId.current !== event.pointerId) return;
    pointerId.current = null;
    onRelease?.();
  };

  return (
    <button
      type="button"
      aria-label={label}
      onPointerDown={(event) => {
        event.preventDefault();
        event.stopPropagation();
        pointerId.current = event.pointerId;
        try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* capture may be unavailable */ }
        onPress();
      }}
      onPointerUp={(event) => release(event)}
      onPointerCancel={(event) => release(event)}
      onLostPointerCapture={(event) => release(event)}
      onContextMenu={(event) => event.preventDefault()}
      className={`pointer-events-auto flex touch-none select-none items-center justify-center rounded-full border font-bold text-white backdrop-blur active:scale-95 ${
        primary
          ? 'h-14 w-14 border-white/25 bg-accent/75 shadow-glow active:bg-accent'
          : small
            ? 'h-11 w-11 border-white/15 bg-black/45 active:bg-white/15'
            : 'h-14 w-14 border-white/20 bg-black/45 active:bg-white/15'
      }`}
    >
      {children}
    </button>
  );
}

function EmoteWheel({ open, emotes, onToggle, onClose, onSelect }: { open: boolean; emotes: EmoteId[]; onToggle: () => void; onClose: () => void; onSelect: (emoteId: EmoteId) => void }) {
  const available = emotes.filter((emote): emote is EmoteId => (EMOTE_IDS as readonly string[]).includes(emote)).slice(0, 8);
  return (
    <>
      <button type="button" className="absolute bottom-4 right-4 z-30 hidden h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-black/55 text-white/80 shadow-lg backdrop-blur hover:bg-black/75 md:flex" onClick={onToggle} aria-label="Toggle emotes" title="Emotes · B"><Laugh className="h-5 w-5" /></button>
      {open && <div className="absolute bottom-32 right-2 z-40 h-52 w-52 rounded-full border border-white/15 bg-black/80 shadow-2xl backdrop-blur-xl md:bottom-20 md:right-4">
        <div className="absolute left-1/2 top-1/2 flex h-12 w-12 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-white/55"><Laugh className="h-5 w-5" /></div>
        {available.map((emote, index) => {
          const angle = (-90 + index * (360 / available.length)) * Math.PI / 180;
          return <button type="button" key={emote} title={EMOTE_LABELS[emote]} aria-label={EMOTE_LABELS[emote]} onClick={() => onSelect(emote)} className="absolute flex h-11 w-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-white/15 bg-ink-800 px-1 text-center text-[9px] font-semibold text-white/80 hover:border-accent hover:bg-accent/25" style={{ left: `${50 + Math.cos(angle) * 36}%`, top: `${50 + Math.sin(angle) * 36}%` }}>{EMOTE_LABELS[emote]}</button>;
        })}
        {!available.length && <button type="button" onClick={onClose} className="absolute inset-x-6 bottom-5 text-center text-[10px] text-white/55">Equip emotes in Avatar settings</button>}
      </div>}
    </>
  );
}

function Joystick({ size, opacity, racing }: { size: number; opacity: number; racing: boolean }) {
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
    const deadzone = 6;
    const strength = Math.min(1, Math.max(0, (distance - deadzone) / Math.max(1, radius - deadzone)));
    const magnitude = Math.hypot(dx, dy) || 1;
    setKnob({ x: dx, y: dy });
    usePlayerInput.getState().setMove((dx / magnitude) * strength, (-dy / magnitude) * strength);
    if (racing) usePlayerInput.getState().setThrottle((-dy / Math.max(1, radius)) * (strength > 0 ? 1 : 0));
  };

  const release = () => {
    setActive(false);
    setKnob({ x: 0, y: 0 });
    usePlayerInput.getState().setMove(0, 0);
    if (racing) usePlayerInput.getState().setThrottle(0);
    pointerId.current = null;
  };

  const dimension = Math.round(128 * size);

  return (
    <div
      ref={baseRef}
      onPointerDown={(event) => {
        event.preventDefault();
        event.stopPropagation();
        pointerId.current = event.pointerId;
        try { (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId); } catch { /* no capture */ }
        setActive(true);
        update(event.clientX, event.clientY);
      }}
      onPointerMove={(event) => {
        if (pointerId.current !== event.pointerId) return;
        update(event.clientX, event.clientY);
      }}
      onPointerUp={(event) => { if (pointerId.current === event.pointerId) release(); }}
      onPointerCancel={release}
      onLostPointerCapture={() => { if (pointerId.current !== null) release(); }}
      style={{ width: dimension, height: dimension, opacity }}
      className="pointer-events-auto relative flex touch-none select-none items-center justify-center rounded-full border border-white/15 bg-black/35 backdrop-blur"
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
