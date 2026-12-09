import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Bell,
  CheckCircle2,
  ChevronRight,
  Download,
  Gamepad2,
  HardDrive,
  Info,
  LogOut,
  MonitorSmartphone,
  Package,
  RefreshCw,
  RotateCcw,
  Shield,
  Smartphone,
  Trash2,
  User,
} from 'lucide-react';
import { useAuthStore } from '../store/auth';
import { useResourcesStore, formatBytes } from '../store/resources';
import { toast } from '../store/ui';
import { assetUrl, platform } from '../lib/session';
import { KENNEY_ASSETS } from '@bloxer/shared';
import { Avatar, Badge, Button, Card, Progress } from '../components/ui';
import { THEME_META, THEME_NAMES, useThemeStore, type ThemeChoice } from '../store/theme';
import { getGraphicsPreference, getGraphicsProfile, setGraphicsPreference, type GraphicsQuality } from '../lib/graphics';
import { useControlStore } from '../store/controls';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export default function SettingsPage() {
  const user = useAuthStore((state) => state.user);
  const logout = useAuthStore((state) => state.logout);
  const navigate = useNavigate();
  const manifest = useResourcesStore((state) => state.manifest);
  const selectedTheme = useThemeStore((state) => state.selectedTheme);
  const accentColor = useThemeStore((state) => state.accentColor);
  const setTheme = useThemeStore((state) => state.setPreferences);
  const resetTheme = useThemeStore((state) => state.reset);
  const installedPacks = useResourcesStore((state) => state.installedPacks);
  const installedSizes = useResourcesStore((state) => state.installedSizes);
  const packDownloads = useResourcesStore((state) => state.packDownloads);
  const storage = useResourcesStore((state) => state.storage);
  const downloadPack = useResourcesStore((state) => state.downloadPack);
  const deletePack = useResourcesStore((state) => state.deletePack);
  const refreshStorage = useResourcesStore((state) => state.refreshStorage);
  const initialize = useResourcesStore((state) => state.initialize);
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [graphicsQuality, setGraphicsQuality] = useState<GraphicsQuality>(() => getGraphicsPreference());
  const controls = useControlStore();
  const characters = KENNEY_ASSETS.filter((asset) => asset.type === 'character');

  useEffect(() => {
    const handler = (event: Event) => {
      event.preventDefault();
      setInstallEvent(event as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  useEffect(() => {
    void refreshStorage();
  }, [refreshStorage]);

  if (!user) return null;

  const install = async () => {
    if (!installEvent) {
      toast.info('Install Bloxer', 'Use your browser menu → “Install app” or “Add to Home Screen”.');
      return;
    }
    await installEvent.prompt();
    const choice = await installEvent.userChoice;
    if (choice.outcome === 'accepted') toast.success('Bloxer installed');
    setInstallEvent(null);
  };

  const packs = manifest?.packs ?? [];

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-4 sm:px-6 sm:py-6 lg:px-8">
      <div className="mb-5">
        <h1 className="page-title">Settings</h1>
        <p className="mt-1 text-sm text-white/45">Manage your account, app and downloaded resources.</p>
      </div>

      <div className="space-y-4">
        <Card>
          <div className="mb-4 flex items-center justify-between gap-3">
            <div><h2 className="text-sm font-semibold uppercase tracking-wide text-white/55">Appearance</h2><p className="mt-1 text-xs text-white/40">Choose a theme. Changes apply immediately and sync to your account.</p></div>
            <Button size="sm" variant="secondary" onClick={resetTheme}>Reset</Button>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
            <button onClick={() => setTheme({ selectedTheme: 'system', accentColor })} className={`rounded-md border p-2.5 text-left transition ${selectedTheme === 'system' ? 'border-accent ring-1 ring-accent/30' : 'border-white/10 hover:border-white/25'}`}>
              <div className="mb-2 flex h-12 items-center justify-center rounded-lg border border-white/10 bg-gradient-to-r from-ink-950 to-white text-xs font-semibold text-accent">Aa</div><div className="text-sm font-medium">System Default</div><div className="text-[11px] text-white/40">Follow device appearance</div>
            </button>
            {THEME_NAMES.map((theme) => {
              const meta = THEME_META[theme];
              return <button key={theme} onClick={() => setTheme({ selectedTheme: theme as ThemeChoice, accentColor })} aria-pressed={selectedTheme === theme} className={`rounded-md border p-2.5 text-left transition ${selectedTheme === theme ? 'border-accent ring-1 ring-accent/30' : 'border-white/10 hover:border-white/25'}`}>
                <div className="mb-2 flex h-12 items-end gap-1 rounded-lg border p-2" style={{ backgroundColor: meta.bg, borderColor: `${meta.accent}66` }}>
                  <span className="h-5 w-1/2 rounded" style={{ backgroundColor: meta.surface }} /><span className="ml-auto h-3 w-4 rounded" style={{ backgroundColor: accentColor ?? meta.accent }} /><span className="ml-1 text-xs font-semibold" style={{ color: meta.text }}>Aa</span>
                </div><div className="text-sm font-medium">{meta.label}</div><div className="text-[11px] text-white/40">Bloxer interface theme</div>
              </button>;
            })}
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-white/[0.06] pt-4">
            <div><div className="text-sm font-medium">Accent color</div><div className="text-xs text-white/40">Changes interactive highlights across Bloxer.</div></div>
            <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
              {['#6366f1', '#3b82f6', '#22d3ee', '#10b981', '#f97316', '#ec4899', '#ef4444', '#eab308'].map((color) => <button key={color} aria-label={`Use accent ${color}`} onClick={() => setTheme({ selectedTheme, accentColor: color })} className={`h-7 w-7 rounded-full border-2 ${accentColor === color ? 'border-white ring-2 ring-accent/50' : 'border-transparent'}`} style={{ backgroundColor: color }} />)}
              <label className="flex h-8 items-center gap-2 rounded-lg border border-white/10 px-2 text-xs text-white/55">Custom<input aria-label="Custom accent color" type="color" value={accentColor ?? THEME_META[selectedTheme === 'system' ? 'midnight' : selectedTheme].accent} onChange={(event) => setTheme({ selectedTheme, accentColor: event.target.value })} className="h-6 w-7 cursor-pointer border-0 bg-transparent p-0" /></label>
              {accentColor && <button onClick={() => setTheme({ selectedTheme, accentColor: null })} className="text-xs text-white/45 hover:text-white">Theme accent</button>}
            </div>
          </div>
        </Card>

        <Card>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-sm font-semibold uppercase tracking-wide text-white/55">Game graphics</h2>
              <p className="mt-1 max-w-xl text-xs text-white/40">Choose a performance profile for the 3D player. Auto adapts to this device; Low disables shadows to preserve frame rate.</p>
            </div>
            <label className="min-w-44">
              <span className="label">Quality</span>
              <select value={graphicsQuality} onChange={(event) => {
                const value = event.target.value as GraphicsQuality;
                setGraphicsQuality(value);
                setGraphicsPreference(value);
              }} className="input h-10 capitalize">
                {(['auto', 'low', 'medium', 'high', 'ultra'] as const).map((quality) => <option key={quality} value={quality}>{quality}</option>)}
              </select>
              <span className="mt-1 block text-[11px] text-white/35">Current profile: {getGraphicsProfile(graphicsQuality).quality}</span>
            </label>
          </div>
        </Card>

        <Card>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-white/55"><Gamepad2 className="h-4 w-4" /> Game controls</h2>
              <p className="mt-1 max-w-xl text-xs text-white/40">Camera and touch preferences are saved on this device and applied in every game.</p>
            </div>
            <Button size="sm" variant="secondary" onClick={controls.reset} icon={<RotateCcw className="h-3.5 w-3.5" />}>Defaults</Button>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block">
              <span className="flex items-center justify-between text-sm text-white/70">Camera sensitivity <span className="text-xs text-white/40">{controls.sensitivity.toFixed(2)}×</span></span>
              <input type="range" min={0.2} max={3} step={0.05} value={controls.sensitivity} onChange={(event) => controls.update({ sensitivity: Number(event.target.value) })} className="mt-2 w-full accent-accent" />
            </label>
            <label className="block">
              <span className="flex items-center justify-between text-sm text-white/70">Joystick size <span className="text-xs text-white/40">{Math.round(controls.joystickSize * 128)}px</span></span>
              <input type="range" min={0.7} max={1.5} step={0.05} value={controls.joystickSize} onChange={(event) => controls.update({ joystickSize: Number(event.target.value) })} className="mt-2 w-full accent-accent" />
            </label>
            <label className="block">
              <span className="flex items-center justify-between text-sm text-white/70">Control opacity <span className="text-xs text-white/40">{Math.round(controls.controlOpacity * 100)}%</span></span>
              <input type="range" min={0.35} max={1} step={0.05} value={controls.controlOpacity} onChange={(event) => controls.update({ controlOpacity: Number(event.target.value) })} className="mt-2 w-full accent-accent" />
            </label>
            <label className="block">
              <span className="label">Camera perspective</span>
              <select value={controls.cameraPreference} onChange={(event) => controls.update({ cameraPreference: event.target.value as 'auto' | 'first' | 'third' })} className="input h-10 capitalize">
                <option value="auto">Automatic (genre default)</option>
                <option value="third">Third person</option>
                <option value="first">First person</option>
              </select>
            </label>
          </div>
          <div className="mt-4 grid gap-2 border-t border-white/[0.06] pt-4 sm:grid-cols-2">
            {([
              ['invertY', 'Invert vertical look'],
              ['leftHanded', 'Left-handed controls'],
              ['showControlHints', 'Show control hints'],
              ['sfxEnabled', 'Sound effects'],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => controls.update({ [key]: !controls[key] })}
                className="flex items-center justify-between rounded-md bg-white/[0.03] px-3.5 py-2.5 text-sm text-white/70 transition hover:bg-white/[0.06]"
              >
                <span>{label}</span>
                <span className={`flex h-5 w-9 items-center rounded-full p-0.5 transition ${controls[key] ? 'bg-accent' : 'bg-white/15'}`}>
                  <span className={`h-4 w-4 rounded-full bg-white transition ${controls[key] ? 'translate-x-4' : ''}`} />
                </span>
              </button>
            ))}
          </div>
          <div className="mt-4 border-t border-white/[0.06] pt-4">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-sm text-white/70">Character</span>
              <span className="text-xs text-white/40">Shown in third-person games</span>
            </div>
            <div className="flex gap-2 overflow-x-auto pb-1 thin-scroll">
              <button
                type="button"
                onClick={() => controls.update({ characterId: '' })}
                className={`flex h-20 w-16 shrink-0 flex-col items-center justify-center rounded-md border text-[10px] font-semibold transition ${!controls.characterId ? 'border-accent ring-1 ring-accent/30' : 'border-white/10 hover:border-white/25'}`}
              >
                <span className="mb-1 flex h-11 w-11 items-center justify-center rounded-full bg-gradient-to-br from-accent-600 to-ink-800 text-base">?</span>
                Auto
              </button>
              {characters.map((character) => (
                <button
                  key={character.id}
                  type="button"
                  onClick={() => controls.update({ characterId: character.id })}
                  className={`relative h-20 w-16 shrink-0 overflow-hidden rounded-md border transition ${controls.characterId === character.id ? 'border-accent ring-1 ring-accent/30' : 'border-white/10 hover:border-white/25'}`}
                  title={character.name}
                >
                  {character.thumbnail && <img src={assetUrl(character.thumbnail)} alt={character.name} loading="lazy" className="h-full w-full object-cover" />}
                  <span className="absolute inset-x-0 bottom-0 truncate bg-black/65 px-1 py-0.5 text-[9px] text-white/80">{character.name.replace(/^Character /i, '')}</span>
                </button>
              ))}
            </div>
          </div>
        </Card>

        <Card>
          <h2 className="mb-4 flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-white/40"><User className="h-4 w-4" /> Account</h2>
          <div className="flex flex-wrap items-center gap-4">
            <Avatar src={user.avatar} name={user.displayName} size={56} />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">{user.displayName}</span>
                <Badge tone="accent">{user.role}</Badge>
              </div>
              <div className="text-sm text-white/40">@{user.username} · {user.email}</div>
            </div>
            <Link to={`/profile/${user.username}`}>
              <Button variant="secondary" icon={<ChevronRight className="h-4 w-4" />}>Edit profile</Button>
            </Link>
          </div>
          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            <Link to="/wallet" className="flex items-center justify-between rounded-md bg-white/[0.03] px-3.5 py-2.5 text-sm text-white/60 transition hover:bg-white/[0.06] hover:text-white">
              <span>Wallet & payments</span><ChevronRight className="h-4 w-4" />
            </Link>
            <Link to="/creator" className="flex items-center justify-between rounded-md bg-white/[0.03] px-3.5 py-2.5 text-sm text-white/60 transition hover:bg-white/[0.06] hover:text-white">
              <span>Creator earnings</span><ChevronRight className="h-4 w-4" />
            </Link>
            <Link to="/wallet/ai" className="flex items-center justify-between rounded-md bg-white/[0.03] px-3.5 py-2.5 text-sm text-white/60 transition hover:bg-white/[0.06] hover:text-white">
              <span>Bloxer AI Token Wallet</span><ChevronRight className="h-4 w-4" />
            </Link>
          </div>
        </Card>

        <Card>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-white/40"><Package className="h-4 w-4" /> Resources</h2>
            <Button size="sm" variant="secondary" onClick={() => void initialize()} icon={<RefreshCw className="h-3.5 w-3.5" />}>Check for updates</Button>
          </div>
          <div className="mb-4 flex items-center gap-2 rounded-md bg-white/[0.03] px-3.5 py-2.5 text-xs text-white/40">
            <HardDrive className="h-4 w-4 shrink-0" />
            {storage ? `${formatBytes(storage.usage)} used${storage.quota ? ` of ${formatBytes(storage.quota)} available` : ''}` : 'Storage estimate unavailable'}
            {manifest && <span className="ml-auto">Manifest v{manifest.version}</span>}
          </div>
          <div className="space-y-2">
            {packs.map((pack) => {
              const installed = installedPacks[pack.id];
              const progress = packDownloads[pack.id];
              const busy = progress?.status === 'downloading';
              return (
                <div key={pack.id} className="rounded-md border border-white/[0.06] bg-white/[0.02] p-3.5">
                  <div className="flex items-start gap-3">
                    <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${installed ? 'bg-success/15 text-success' : 'bg-white/[0.05] text-white/40'}`}>
                      {installed ? <CheckCircle2 className="h-4 w-4" /> : <Download className="h-4 w-4" />}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold">{pack.name}</span>
                        {pack.essential && <Badge tone="accent">Required</Badge>}
                        {installed && <Badge tone="success">Installed</Badge>}
                      </div>
                      <p className="mt-0.5 text-xs text-white/40">{pack.description}</p>
                      <div className="mt-1 text-xs text-white/30">{formatBytes(installedSizes[pack.id] ?? pack.size)}</div>
                      {busy && progress && (
                        <div className="mt-2">
                          <Progress value={progress.downloaded} max={progress.total} />
                          <div className="mt-1 text-[11px] text-white/30">{formatBytes(progress.downloaded)} / {formatBytes(progress.total)}</div>
                        </div>
                      )}
                    </div>
                    <div className="flex shrink-0 gap-1.5">
                      {!installed || pack.id === 'essential' ? (
                        <Button size="sm" variant="secondary" loading={busy} onClick={() => void downloadPack(pack.id)}>
                          {installed ? 'Update' : 'Download'}
                        </Button>
                      ) : null}
                      {installed && !pack.essential && (
                        <Button size="sm" variant="ghost" onClick={() => void deletePack(pack.id)} aria-label={`Delete ${pack.name}`}>
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
            {packs.length === 0 && <p className="text-sm text-white/35">Resource manifest not loaded yet.</p>}
          </div>
        </Card>

        <Card>
          <h2 className="mb-4 flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-white/40"><MonitorSmartphone className="h-4 w-4" /> App & device</h2>
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-white/[0.03] px-3.5 py-2.5">
              <div>
                <div className="text-sm font-medium">Install Bloxer</div>
                <div className="text-xs text-white/40">Add Bloxer to your home screen for instant access.</div>
              </div>
              <Button size="sm" variant="secondary" onClick={() => void install()} icon={<Smartphone className="h-4 w-4" />}>Install</Button>
            </div>
            <div className="flex items-center justify-between rounded-md bg-white/[0.03] px-3.5 py-2.5">
              <div>
                <div className="text-sm font-medium">Platform</div>
                <div className="text-xs text-white/40">Current runtime</div>
              </div>
              <Badge tone="info">{platform}</Badge>
            </div>
            <div className="flex items-center justify-between rounded-md bg-white/[0.03] px-3.5 py-2.5">
              <div>
                <div className="text-sm font-medium">Notifications</div>
                <div className="text-xs text-white/40">In-app notifications are delivered in real time.</div>
              </div>
              <Bell className="h-4 w-4 text-white/30" />
            </div>
          </div>
        </Card>

        <Card>
          <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-white/40"><Shield className="h-4 w-4" /> Privacy & safety</h2>
          <p className="text-sm leading-relaxed text-white/45">
            Bloxer stores your session securely. Web refresh tokens are HttpOnly cookies; mobile refresh tokens use the device
            secure preference store. You can sign out of all devices below, which revokes active sessions.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Link to="/notifications"><Button size="sm" variant="secondary">Notification centre</Button></Link>
            <Link to="/friends"><Button size="sm" variant="secondary">Friends & requests</Button></Link>
          </div>
        </Card>

        <Card className="border-danger/20 bg-danger/[0.03]">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-red-300"><LogOut className="h-4 w-4" /> Sign out</h2>
          <p className="mt-1 text-sm text-white/45">You will need to sign in with Google again next time.</p>
          <Button
            variant="danger"
            className="mt-3"
            onClick={() => void logout().then(() => navigate('/login'))}
          >
            Sign out of Bloxer
          </Button>
        </Card>

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-white/[0.05] bg-white/[0.02] px-4 py-3 text-xs text-white/30">
          <span className="inline-flex items-center gap-1.5"><Info className="h-3.5 w-3.5" /> Bloxer 1.0.0</span>
          <span>Made for creators, built for players.</span>
        </div>
      </div>
    </div>
  );
}
