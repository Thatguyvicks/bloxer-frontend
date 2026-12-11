import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Bell,
  UserRound,
  Compass,
  Gamepad2,
  Home,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageCircle,
  Plus,
  Search,
  Settings,
  Shield,
  User,
  Users,
  Wallet,
  X,
  Coins,
  ShoppingBag,
} from 'lucide-react';
import { io, type Socket } from 'socket.io-client';
import { useAuthStore } from '../../store/auth';
import { useUiStore, toast } from '../../store/ui';
import { fetchNotifications } from '../../lib/endpoints';
import { API_URL } from '../../lib/session';
import { formatNumber } from '../../lib/format';
import { Avatar, Badge, Button, IconButton } from '../ui';

interface NavItem {
  to: string;
  label: string;
  icon: typeof Home;
  end?: boolean;
  adminOnly?: boolean;
  badge?: number;
}

export function AppLayout() {
  const user = useAuthStore((state) => state.user);
  const logout = useAuthStore((state) => state.logout);
  const navigate = useNavigate();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [search, setSearch] = useState('');
  const notificationCount = useUiStore((state) => state.notificationCount);
  const setNotificationCount = useUiStore((state) => state.setNotificationCount);
  const socketRef = useRef<Socket | null>(null);

  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    fetchNotifications(1)
      .then((data) => {
        if (!cancelled) setNotificationCount(data.unread);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [user, setNotificationCount]);

  useEffect(() => {
    if (!user) return;
    let socket: Socket | null = null;
    let cancelled = false;
    let delay = 1000;
    let presenceTimer: number | null = null;

    const connect = async () => {
      const { getAccessToken } = await import('../../lib/session');
      const token = getAccessToken();
      if (!token || cancelled) return;
      socket = io(API_URL, {
        path: '/realtime/notifications',
        transports: ['websocket', 'polling'],
        auth: { token },
      });
      socketRef.current = socket;
      socket.on('connect', () => {
        delay = 1000;
        if (presenceTimer !== null) window.clearInterval(presenceTimer);
        presenceTimer = window.setInterval(() => { if (socket?.connected) socket.emit('presence:heartbeat'); }, 30_000);
      });
      socket.on('notification', (payload: { type?: string; title: string; message?: string; link?: string }) => {
        setNotificationCount(useUiStore.getState().notificationCount + 1);
        if (payload.type === 'direct_message') window.dispatchEvent(new CustomEvent('bloxer:direct-message', { detail: { link: payload.link } }));
        toast.info(payload.title, payload.message);
      });
      socket.on('connect_error', () => {
        socket?.disconnect();
        if (!cancelled) {
          window.setTimeout(connect, delay);
          delay = Math.min(delay * 2, 30_000);
        }
      });
    };

    void connect();
    return () => {
      cancelled = true;
      if (presenceTimer !== null) window.clearInterval(presenceTimer);
      socket?.disconnect();
      socketRef.current = null;
    };
  }, [user, setNotificationCount]);

  if (!user) return null;

  const primary: NavItem[] = [
    { to: '/', label: 'Home', icon: Home, end: true },
    { to: '/discover', label: 'Discover', icon: Compass },
    { to: '/avatar', label: 'Avatar', icon: UserRound },
    { to: '/marketplace', label: 'Marketplace', icon: ShoppingBag },
    { to: '/studio', label: 'Create', icon: Gamepad2 },
    { to: '/wallet', label: 'Wallet', icon: Wallet },
  ];

  const secondary: NavItem[] = [
    { to: '/friends', label: 'Friends', icon: Users },
    { to: '/messages', label: 'Messages', icon: MessageCircle },
    { to: '/notifications', label: 'Notifications', icon: Bell, badge: notificationCount },
    { to: '/creator', label: 'Creator Hub', icon: LayoutDashboard },
    { to: `/profile/${user.username}`, label: 'Profile', icon: User },
    { to: '/settings', label: 'Settings', icon: Settings },
  ];

  if (user.role === 'administrator' || user.role === 'moderator') {
    secondary.push({ to: '/admin', label: 'Admin', icon: Shield });
  }

  const submitSearch = (event: React.FormEvent) => {
    event.preventDefault();
    const q = search.trim();
    if (q) navigate(`/discover?q=${encodeURIComponent(q)}`);
  };

  return (
    <div className="flex min-h-[100dvh] bg-ink-950">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 flex-col border-r border-white/[0.06] bg-ink-900/80 backdrop-blur-xl lg:flex">
        <Link to="/" className="flex items-center gap-2.5 px-5 py-5">
          <Brand />
          <span className="text-xl font-bold tracking-tight">Bloxer</span>
        </Link>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 pb-4">
          {primary.map((item) => (
            <NavItemLink key={item.to} item={item} />
          ))}
          <div className="my-3 h-px bg-white/[0.06]" />
          {secondary.map((item) => (
            <NavItemLink key={item.to} item={item} />
          ))}
        </nav>

        <div className="border-t border-white/[0.06] p-3">
          <div className="mb-3 flex items-center justify-between rounded-md bg-white/[0.04] px-3 py-2">
            <span className="flex items-center gap-1.5 text-sm font-semibold text-gold">
              <Coins className="h-4 w-4" /> {formatNumber(user.walletBalance)}
            </span>
            <Link to="/wallet" className="text-xs font-medium text-accent-300 hover:text-accent-200">
              Add
            </Link>
          </div>
          <Link to={`/profile/${user.username}`} className="flex items-center gap-3 rounded-md px-2 py-2 transition hover:bg-white/[0.05]">
            <Avatar src={user.avatar} name={user.displayName} size={36} />
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-semibold">{user.displayName}</div>
              <div className="truncate text-xs text-white/40">@{user.username}</div>
            </div>
          </Link>
          <button
            onClick={() => void logout().then(() => navigate('/login'))}
            className="mt-1 flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-sm text-white/45 transition hover:bg-danger/10 hover:text-red-300"
          >
            <LogOut className="h-4 w-4" /> Sign out
          </button>
        </div>
      </aside>

      {/* Mobile drawer */}
      {menuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" onClick={() => setMenuOpen(false)}>
          <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" />
          <motion.aside
            initial={{ x: -300 }}
            animate={{ x: 0 }}
            className="absolute inset-y-0 left-0 flex w-[82%] max-w-xs flex-col border-r border-white/10 bg-ink-900"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-5">
              <Link to="/" className="flex items-center gap-2.5">
                <Brand />
                <span className="text-xl font-bold">Bloxer</span>
              </Link>
              <IconButton label="Close menu" onClick={() => setMenuOpen(false)} size="sm">
                <X className="h-4 w-4" />
              </IconButton>
            </div>
            <nav className="flex-1 space-y-1 overflow-y-auto px-3">
              {[...primary, ...secondary].map((item) => (
                <NavItemLink key={item.to} item={item} />
              ))}
            </nav>
            <div className="border-t border-white/[0.06] p-4">
              <Link to="/wallet" className="mb-3 flex items-center justify-between rounded-md bg-white/[0.04] px-3 py-2">
                <span className="text-sm text-white/50">Balance</span>
                <span className="flex items-center gap-1.5 text-sm font-semibold text-gold">
                  <Coins className="h-4 w-4" /> {formatNumber(user.walletBalance)}
                </span>
              </Link>
              <button
                onClick={() => void logout().then(() => navigate('/login'))}
                className="flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-sm text-white/50 hover:bg-danger/10 hover:text-red-300"
              >
                <LogOut className="h-4 w-4" /> Sign out
              </button>
            </div>
          </motion.aside>
        </div>
      )}

      {/* Main column */}
      <div className="flex min-w-0 flex-1 flex-col lg:pl-64">
        <header className="safe-top sticky top-0 z-30 border-b border-white/[0.06] bg-ink-950/85 backdrop-blur-xl">
          <div className="flex h-12 items-center gap-2 px-3 sm:h-16 sm:px-6">
            <IconButton label="Open menu" className="lg:hidden" onClick={() => setMenuOpen(true)}>
              <Menu className="h-5 w-5" />
            </IconButton>
            <Link to="/" className="flex items-center gap-2 lg:hidden">
              <Brand size={26} />
            </Link>

            <form onSubmit={submitSearch} className="relative ml-1 hidden max-w-md flex-1 sm:block">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/30" />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search games, creators…"
                className="input h-10 pl-9"
                aria-label="Search games"
              />
            </form>

            <div className="ml-auto flex items-center gap-1 sm:gap-2">
              <Link to="/studio" className="hidden sm:block">
                <Button size="sm" variant="secondary" icon={<Plus className="h-4 w-4" />}>
                  Create
                </Button>
              </Link>
              <Link to="/wallet" className="flex items-center gap-1.5 rounded-lg bg-white/[0.05] px-2.5 py-1.5 text-sm font-semibold text-gold sm:hidden">
                <Coins className="h-4 w-4" /> {formatNumber(user.walletBalance)}
              </Link>
              <Link to="/notifications" className="relative">
                <IconButton label="Notifications">
                  <Bell className="h-5 w-5" />
                </IconButton>
                {notificationCount > 0 && (
                  <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[10px] font-bold text-white">
                    {notificationCount > 9 ? '9+' : notificationCount}
                  </span>
                )}
              </Link>
              <Link to={`/profile/${user.username}`} className="ml-1">
                <Avatar src={user.avatar} name={user.displayName} size={32} />
              </Link>
            </div>
          </div>
          <form onSubmit={submitSearch} className="px-3 pb-2 sm:hidden">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/30" />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search games, creators…"
                className="input h-9 pl-9 text-sm"
                aria-label="Search games"
              />
            </div>
          </form>
        </header>

        <main className="min-w-0 flex-1 pb-[calc(var(--nav-height)+var(--safe-bottom)+1rem)] lg:pb-10">
          <Outlet />
        </main>
      </div>

      {/* Mobile bottom nav */}
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-white/[0.08] bg-ink-900/95 backdrop-blur-xl lg:hidden">
        <div className="mx-auto grid max-w-lg grid-cols-6">
          {[
            { to: '/', label: 'Home', icon: Home, end: true },
            { to: '/discover', label: 'Discover', icon: Compass },
            { to: '/avatar', label: 'Avatar', icon: UserRound },
            { to: '/studio', label: 'Create', icon: Plus },
            { to: '/friends', label: 'Friends', icon: Users },
            { to: `/profile/${user.username}`, label: 'Profile', icon: User },
          ].map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `relative flex h-[var(--nav-height)] flex-col items-center justify-center gap-1 text-[10px] font-semibold tracking-wide ${
                  isActive ? 'text-white' : 'text-white/40'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && <span className="absolute inset-x-5 top-0 h-0.5 rounded-full bg-accent" />}
                  <item.icon
                    className={
                      item.label === 'Create'
                        ? 'h-8 w-8 rounded-md bg-accent p-1.5 text-white shadow-[0_8px_20px_-10px_rgba(0,0,0,0.9)]'
                        : 'h-5 w-5'
                    }
                  />
                  <span className={isActive ? 'text-accent-200' : undefined}>{item.label}</span>
                </>
              )}
            </NavLink>
          ))}
        </div>
        <div className="safe-bottom" />
      </nav>
    </div>
  );
}

function NavItemLink({ item }: { item: NavItem }) {
  const Icon = item.icon;
  return (
    <NavLink
      to={item.to}
      end={item.end}
      className={({ isActive }) => `nav-item ${isActive ? 'nav-item-active' : ''}`}
    >
      <Icon className="h-4.5 w-4.5 h-[18px] w-[18px]" />
      <span className="flex-1">{item.label}</span>
      {item.badge ? <Badge tone="danger">{item.badge > 99 ? '99+' : item.badge}</Badge> : null}
    </NavLink>
  );
}

export function Brand({ size = 32 }: { size?: number }) {
  return (
    <span
      className="relative inline-flex items-center justify-center overflow-hidden rounded-[22%] border border-white/20 bg-black font-black tracking-tighter text-white shadow-glow"
      style={{ width: size, height: size, fontSize: size * 0.54 }}
      aria-hidden
    >
      B
      <span className="absolute bottom-[18%] left-[22%] h-[12%] w-[12%] rounded-[2px] bg-white/90" />
      <span className="absolute bottom-[18%] right-[22%] h-[12%] w-[12%] rounded-[2px] bg-white/60" />
    </span>
  );
}
