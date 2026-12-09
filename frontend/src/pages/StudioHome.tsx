import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Box,
  Clock,
  Gamepad2,
  Globe,
  MoreVertical,
  Plus,
  Sparkles,
  Trash2,
  Wand2,
} from 'lucide-react';
import type { ProjectSummary } from '../lib/types';
import { createProject, deleteProject, fetchMyGames, fetchProjects } from '../lib/endpoints';
import { useAuthStore } from '../store/auth';
import { toast } from '../store/ui';
import { gameThumbnail, generatedThumbnail } from '../lib/thumbnail';
import { formatNumber, timeAgo } from '../lib/format';
import { Badge, Button, Card, EmptyState, Field, Input, Modal, PageLoader, Textarea } from '../components/ui';
import { makeTemplateScene, STUDIO_TEMPLATES, type StudioTemplate } from '../studio/library';

export default function StudioHomePage() {
  const user = useAuthStore((state) => state.user);
  const navigate = useNavigate();
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [games, setGames] = useState<Array<{ id: string; title: string; slug: string; thumbnail?: string; status: string; activePlayers: number; totalVisits: number; likes: number; updatedAt: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [creating, setCreating] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ProjectSummary | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [menuId, setMenuId] = useState<string | null>(null);
  const [templateQuery, setTemplateQuery] = useState('');
  const [templateGenre, setTemplateGenre] = useState('');
  const [templatePreview, setTemplatePreview] = useState<StudioTemplate | null>(null);

  const load = () => {
    setLoading(true);
    Promise.all([fetchProjects(), fetchMyGames()])
      .then(([projectData, gameData]) => {
        setProjects(projectData.items);
        setGames(gameData.items);
      })
      .catch((err: Error) => toast.error('Could not load Studio', err.message))
      .finally(() => setLoading(false));
  };

  useEffect(load, []);

  const create = async () => {
    if (title.trim().length < 3) {
      toast.error('Title too short', 'Use at least 3 characters.');
      return;
    }
    setCreating(true);
    try {
      const result = await createProject({ title: title.trim(), description: description.trim() });
      toast.success('Project created');
      setCreateOpen(false);
      navigate(`/studio/${result.id}`);
    } catch (err) {
      toast.error('Could not create project', err instanceof Error ? err.message : undefined);
    } finally {
      setCreating(false);
    }
  };

  const createWithAI = async () => {
    setCreating(true);
    try {
      const result = await createProject({ title: 'AI Game', description: 'A game created with Bloxer AI.' });
      navigate(`/studio/${result.id}?ai=1`);
    } catch (err) {
      toast.error('Could not start AI project', err instanceof Error ? err.message : undefined);
    } finally {
      setCreating(false);
    }
  };

  const createFromTemplate = async (template: StudioTemplate) => {
    setCreating(true);
    try {
      const { sceneData, settings } = makeTemplateScene(template);
      const result = await createProject({ title: template.name, description: template.description, sceneData, settings });
      toast.success('Template copied to your projects', `${template.name} is ready to customize.`);
      navigate(`/studio/${result.id}`);
    } catch (err) {
      toast.error('Could not create from template', err instanceof Error ? err.message : undefined);
    } finally {
      setCreating(false);
    }
  };

  const remove = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteProject(deleteTarget.id);
      setProjects((items) => items.filter((item) => item.id !== deleteTarget.id));
      setDeleteTarget(null);
      toast.success('Project deleted');
    } catch (err) {
      toast.error('Could not delete project', err instanceof Error ? err.message : undefined);
    } finally {
      setDeleting(false);
    }
  };

  if (loading) return <PageLoader label="Loading your projects…" />;

  return (
    <div className="px-4 py-4 sm:px-6 sm:py-6 lg:px-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="page-title">Studio</h1>
          <p className="mt-1 text-sm text-white/45">Create 3D worlds with Kenney models, gameplay logic and multiplayer, then publish them to the world.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" loading={creating} onClick={() => void createWithAI()} icon={<Sparkles className="h-4 w-4" />}>Create with AI</Button>
          <Button onClick={() => setCreateOpen(true)} icon={<Plus className="h-4 w-4" />}>New project</Button>
        </div>
      </div>

      <div className="mb-8 grid gap-3 sm:grid-cols-3">
        <Card className="flex items-center gap-3 p-4">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent/15 text-accent-300"><Box className="h-5 w-5" /></div>
          <div><div className="text-xl font-bold">{projects.length}</div><div className="text-xs text-white/40">Projects</div></div>
        </Card>
        <Card className="flex items-center gap-3 p-4">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-aqua/15 text-cyan-300"><Globe className="h-5 w-5" /></div>
          <div><div className="text-xl font-bold">{games.filter((game) => game.status === 'published').length}</div><div className="text-xs text-white/40">Published</div></div>
        </Card>
        <Card className="flex items-center gap-3 p-4">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gold/15 text-amber-300"><Gamepad2 className="h-5 w-5" /></div>
          <div><div className="text-xl font-bold">{formatNumber(games.reduce((sum, game) => sum + game.activePlayers, 0))}</div><div className="text-xs text-white/40">Playing now</div></div>
        </Card>
      </div>

      <section className="mb-9 rounded-lg border border-accent/20 bg-gradient-to-br from-accent/10 via-ink-900 to-ink-900 p-4 sm:p-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div><h2 className="text-lg font-semibold">3D Kenney templates</h2><p className="mt-1 text-sm text-white/45">Start from a playable 3D world assembled from real Kenney models. Every use creates your own project copy.</p></div>
          <div className="flex gap-2">
            <Input aria-label="Search templates" value={templateQuery} onChange={(event) => setTemplateQuery(event.target.value)} placeholder="Find a genre…" className="h-9 w-36 sm:w-48" />
            <select value={templateGenre} onChange={(event) => setTemplateGenre(event.target.value)} className="input h-9 w-32 text-xs"><option value="">All genres</option>{Array.from(new Set(STUDIO_TEMPLATES.map((item) => item.genre))).map((genre) => <option key={genre}>{genre}</option>)}</select>
          </div>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {STUDIO_TEMPLATES.filter((template) => (!templateGenre || template.genre === templateGenre) && `${template.name} ${template.genre} ${template.description}`.toLowerCase().includes(templateQuery.toLowerCase())).map((template) => (
            <Card key={template.id} className="overflow-hidden border-white/[0.07] bg-ink-950/60">
              <div className="relative flex h-24 items-end justify-between overflow-hidden p-3" style={{ background: `radial-gradient(ellipse at 75% 20%, ${template.color}88, transparent 55%), linear-gradient(135deg, ${template.color}35, #101426)` }}>
                {template.thumbnail
                  ? <img src={template.thumbnail} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover opacity-90" />
                  : <div className="text-3xl text-white/85">{template.icon}</div>}
                <div className="absolute inset-0 bg-gradient-to-t from-ink-950 via-ink-950/20 to-transparent" />
                <div className="relative"><Badge>{template.difficulty}</Badge></div>
              </div>
              <div className="p-3.5"><div className="flex items-start justify-between gap-2"><div><div className="text-sm font-semibold">{template.name}</div><div className="text-[11px] text-accent-200">{template.genre}</div></div><div className="text-right text-[10px] text-white/35">{template.rating}<br />{template.uses}</div></div>
                <p className="mt-2 line-clamp-2 min-h-8 text-xs leading-relaxed text-white/45">{template.description}</p>
                <div className="mt-2 flex flex-wrap gap-1">{template.mechanics.slice(0,3).map((mechanic) => <span key={mechanic} className="rounded bg-white/[0.05] px-1.5 py-1 text-[10px] text-white/45">{mechanic}</span>)}</div>
                <div className="mt-3 flex gap-2"><Button size="sm" variant="secondary" className="flex-1" onClick={() => setTemplatePreview(template)}>Preview details</Button><Button size="sm" className="flex-1" loading={creating} onClick={() => void createFromTemplate(template)}>Use template</Button></div>
              </div>
            </Card>
          ))}
        </div>
      </section>

      <div className="mb-8">
        <div className="mb-3 flex items-end justify-between">
          <div>
            <h2 className="text-lg font-semibold">Your projects</h2>
            <p className="text-sm text-white/40">Continue building or start something new.</p>
          </div>
          <Button variant="ghost" size="sm" onClick={() => setCreateOpen(true)} icon={<Wand2 className="h-4 w-4" />}>Start blank</Button>
        </div>
        {projects.length === 0 ? (
          <EmptyState
            icon={<Box className="h-6 w-6" />}
            title="No projects yet"
            description="Create a project to open the 3D Studio. Everything saves automatically to your account."
            action={<Button onClick={() => setCreateOpen(true)} icon={<Plus className="h-4 w-4" />}>Create your first project</Button>}
          />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {projects.map((project) => {
              const published = games.find((game) => game.id === project.publishedGameId);
              return (
                <div key={project.id} className="group relative overflow-hidden rounded-lg border border-white/[0.07] bg-ink-850 transition hover:border-white/[0.15]">
                  <Link to={`/studio/${project.id}`} className="block">
                    <div className="relative aspect-video overflow-hidden bg-gradient-to-br from-accent-800/60 via-ink-850 to-ink-900">
                      <img
                        src={gameThumbnail(project.thumbnail, project.title, project.category)}
                        alt=""
                        onError={(event) => {
                          const fallback = generatedThumbnail(project.title, project.category);
                          if (event.currentTarget.src !== fallback) event.currentTarget.src = fallback;
                        }}
                        className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                      />
                      <div className="absolute left-2 top-2 flex gap-1.5">
                        {published ? <Badge tone="success">{published.status}</Badge> : <Badge>Draft</Badge>}
                      </div>
                    </div>
                  </Link>
                  <div className="p-3.5">
                    <div className="flex items-start justify-between gap-1">
                      <Link to={`/studio/${project.id}`} className="truncate text-sm font-semibold hover:text-accent-300">{project.title}</Link>
                      <div className="relative">
                        <button onClick={() => setMenuId(menuId === project.id ? null : project.id)} className="rounded p-0.5 text-white/30 hover:text-white" aria-label="Project menu">
                          <MoreVertical className="h-4 w-4" />
                        </button>
                        {menuId === project.id && (
                          <div className="absolute right-0 top-6 z-10 w-36 rounded-lg border border-white/10 bg-ink-800 p-1 shadow-float">
                            <button onClick={() => { setDeleteTarget(project); setMenuId(null); }} className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-xs text-red-300 hover:bg-danger/10">
                              <Trash2 className="h-3.5 w-3.5" /> Delete
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="mt-1 flex items-center gap-2 text-[11px] text-white/35">
                      <span className="inline-flex items-center gap-1"><Clock className="h-3 w-3" /> {timeAgo(project.lastSavedAt ?? project.updatedAt)}</span>
                      <span>v{project.version}</span>
                    </div>
                    <div className="mt-2.5 flex gap-1.5">
                      <Link to={`/studio/${project.id}`} className="flex-1">
                        <Button size="sm" variant="secondary" className="w-full">Edit</Button>
                      </Link>
                      {published && (
                        <Link to={`/game/${published.slug}`}>
                          <Button size="sm" variant="ghost" aria-label="View published game"><Globe className="h-3.5 w-3.5" /></Button>
                        </Link>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div>
        <div className="mb-3 flex items-end justify-between">
          <div>
            <h2 className="text-lg font-semibold">Published games</h2>
            <p className="text-sm text-white/40">Track how your live games are performing.</p>
          </div>
          <Link to="/creator" className="text-sm text-accent-300 hover:text-accent-200">Creator dashboard</Link>
        </div>
        {games.length === 0 ? (
          <EmptyState icon={<Globe className="h-6 w-6" />} title="Nothing published yet" description="Publish a project to make it playable and start earning." />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {games.map((game) => (
              <Card key={game.id} className="flex gap-3 p-3">
                <div className="h-16 w-24 shrink-0 overflow-hidden rounded-lg bg-ink-800">
                  <img
                    src={gameThumbnail(game.thumbnail, game.title)}
                    alt=""
                    onError={(event) => {
                      const fallback = generatedThumbnail(game.title);
                      if (event.currentTarget.src !== fallback) event.currentTarget.src = fallback;
                    }}
                    className="h-full w-full object-cover"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <Link to={`/game/${game.slug}`} className="truncate text-sm font-semibold hover:text-accent-300">{game.title}</Link>
                    <Badge tone={game.status === 'published' ? 'success' : 'neutral'}>{game.status}</Badge>
                  </div>
                  <div className="mt-1 text-xs text-white/40">{formatNumber(game.activePlayers)} playing · {formatNumber(game.totalVisits)} visits</div>
                  <div className="text-xs text-white/30">{formatNumber(game.likes)} likes · updated {timeAgo(game.updatedAt)}</div>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>

      <Modal
        open={Boolean(templatePreview)}
        onClose={() => setTemplatePreview(null)}
        title={templatePreview?.name ?? 'Template'}
        description={templatePreview ? `${templatePreview.genre} · ${templatePreview.difficulty} · ${templatePreview.platforms.join(', ')}` : undefined}
        footer={<><Button variant="ghost" onClick={() => setTemplatePreview(null)}>Close</Button><Button loading={creating} onClick={() => templatePreview && void createFromTemplate(templatePreview)}>Create my copy</Button></>}
      >
        {templatePreview && <div className="space-y-4"><div className="relative flex h-36 items-center justify-center overflow-hidden rounded-xl text-5xl" style={{background:`radial-gradient(circle, ${templatePreview.color}88, #12172a`}}>{templatePreview.thumbnail ? <img src={templatePreview.thumbnail} alt="" className="h-full w-full object-contain p-2" /> : templatePreview.icon}</div><p className="text-sm leading-relaxed text-white/65">{templatePreview.description}</p><div><div className="text-xs font-semibold text-white/70">Included gameplay</div><div className="mt-1 flex flex-wrap gap-1">{templatePreview.mechanics.map((item)=><Badge key={item}>{item}</Badge>)}</div></div><div className="grid gap-3 text-xs sm:grid-cols-2"><div><div className="font-semibold text-white/70">Starter characters and assets</div><p className="mt-1 text-white/45">{templatePreview.characters.join(', ')} · {templatePreview.assets.join(', ')}</p></div><div><div className="font-semibold text-white/70">Customize</div><p className="mt-1 text-white/45">{templatePreview.customization.join(' · ')}</p></div></div></div>}
      </Modal>

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create a new world"
        description="Start with a baseplate, spawn pad and a sample collectible."
        footer={
          <>
            <Button variant="ghost" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button loading={creating} onClick={() => void create()} icon={<Sparkles className="h-4 w-4" />}>Create project</Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="Project title">
            <Input value={title} onChange={(event) => setTitle(event.target.value.slice(0, 80))} placeholder="My awesome world" autoFocus />
          </Field>
          <Field label="Description" hint="You can change this before publishing.">
            <Textarea value={description} onChange={(event) => setDescription(event.target.value.slice(0, 500))} placeholder="A quick summary of your game idea." />
          </Field>
          <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2 text-xs text-white/35">
            {user?.role === 'player' ? 'Creating a project upgrades your account to creator.' : 'Your project saves automatically while you build.'}
          </div>
        </div>
      </Modal>

      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete project?"
        description="This permanently removes the project and its version history. Published games must be unpublished first."
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleteTarget(null)}>Cancel</Button>
            <Button variant="danger" loading={deleting} onClick={() => void remove()} icon={<Trash2 className="h-4 w-4" />}>Delete project</Button>
          </>
        }
      >
        <p className="text-sm text-white/55">You are about to delete <strong className="text-white">{deleteTarget?.title}</strong>.</p>
      </Modal>
    </div>
  );
}
