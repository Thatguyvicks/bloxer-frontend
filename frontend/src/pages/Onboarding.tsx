import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Camera, Check, Sparkles } from 'lucide-react';
import { useAuthStore } from '../store/auth';
import { updateProfile, uploadAsset } from '../lib/endpoints';
import { assetUrl } from '../lib/session';
import { toast } from '../store/ui';
import { Brand } from '../components/layout/AppLayout';
import { Avatar, Button, Card, Field, Input, Textarea } from '../components/ui';

export default function OnboardingPage() {
  const user = useAuthStore((state) => state.user);
  const patchUser = useAuthStore((state) => state.patchUser);
  const navigate = useNavigate();
  const fileRef = useRef<HTMLInputElement>(null);
  const [username, setUsername] = useState(user?.username ?? '');
  const [displayName, setDisplayName] = useState(user?.displayName ?? '');
  const [bio, setBio] = useState(user?.bio ?? '');
  const [avatar, setAvatar] = useState(user?.avatar ?? '');
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!user) return null;

  const uploadAvatar = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      setError('Choose an image file for your avatar.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('Avatar must be smaller than 5MB.');
      return;
    }
    setUploading(true);
    setError(null);
    try {
      const result = await uploadAsset(file, { name: `${username}-avatar`, assetType: 'thumbnail', category: 'Avatars' });
      setAvatar(result.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not upload avatar');
    } finally {
      setUploading(false);
    }
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    const cleanUsername = username.trim().toLowerCase();
    if (!/^[a-z0-9_]{3,20}$/.test(cleanUsername)) {
      setError('Username must be 3–20 characters using letters, numbers and underscores.');
      return;
    }
    if (!displayName.trim()) {
      setError('Add a display name.');
      return;
    }
    setSaving(true);
    try {
      await updateProfile({
        username: cleanUsername,
        displayName: displayName.trim(),
        bio: bio.trim(),
        avatar,
      });
      patchUser({ username: cleanUsername, displayName: displayName.trim(), bio: bio.trim(), avatar, onboarded: true });
      toast.success('Profile ready', 'Welcome to Bloxer!');
      navigate('/', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save your profile');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center px-4 py-10">
      <div className="pointer-events-none absolute -top-32 left-1/2 h-72 w-72 -translate-x-1/2 rounded-full bg-accent/20 blur-[120px]" />
      <div className="relative w-full max-w-lg">
        <div className="mb-6 flex flex-col items-center text-center">
          <Brand size={44} />
          <h1 className="mt-4 text-3xl font-bold tracking-tight">Set up your profile</h1>
          <p className="mt-1.5 text-sm text-white/45">This is how other players will see you across Bloxer.</p>
        </div>
        <Card className="p-6 sm:p-7">
          <form onSubmit={submit} className="space-y-5">
            <div className="flex items-center gap-4">
              <div className="relative">
                <Avatar src={avatar} name={displayName || user.username} size={72} />
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="absolute -bottom-1 -right-1 flex h-7 w-7 items-center justify-center rounded-full bg-accent text-white shadow hover:bg-accent-400"
                  aria-label="Upload avatar"
                >
                  {uploading ? <span className="h-3 w-3 animate-spin rounded-full border-2 border-white/40 border-t-white" /> : <Camera className="h-3.5 w-3.5" />}
                </button>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) void uploadAvatar(file);
                  }}
                />
              </div>
              <div className="flex-1">
                <div className="text-sm font-medium">Profile picture</div>
                <p className="text-xs text-white/40">Optional. PNG, JPG or WebP up to 5MB.</p>
                {avatar && (
                  <button type="button" onClick={() => setAvatar('')} className="mt-1 text-xs text-white/40 hover:text-white">
                    Remove photo
                  </button>
                )}
              </div>
            </div>

            <Field label="Username" hint="Letters, numbers and underscores. This is unique.">
              <Input
                value={username}
                onChange={(event) => setUsername(event.target.value.replace(/[^a-zA-Z0-9_]/g, '').slice(0, 20))}
                placeholder="yourname"
                autoComplete="off"
              />
            </Field>

            <Field label="Display name">
              <Input value={displayName} onChange={(event) => setDisplayName(event.target.value.slice(0, 40))} placeholder="Your display name" />
            </Field>

            <Field label="Bio" hint={`${bio.length}/160 characters`}>
              <Textarea
                value={bio}
                onChange={(event) => setBio(event.target.value.slice(0, 160))}
                placeholder="Tell the community a little about yourself and the games you love."
                className="min-h-[88px]"
              />
            </Field>

            {error && <div className="rounded-xl border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-red-200">{error}</div>}

            <Button type="submit" size="lg" className="w-full" loading={saving} icon={<Check className="h-4 w-4" />}>
              Enter Bloxer
            </Button>
          </form>
        </Card>
        <p className="mt-4 flex items-center justify-center gap-1.5 text-center text-xs text-white/30">
          <Sparkles className="h-3.5 w-3.5" /> You can change these details any time in Settings.
        </p>
      </div>
    </div>
  );
}
