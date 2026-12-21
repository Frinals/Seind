import { useState, type FormEvent } from 'react';
import { User, AtSign, Loader2, ArrowRight, AlertCircle } from 'lucide-react';
import { supabase } from '../lib/supabase';

export interface ProfileSetupProps {
  userId: string;
  suggestedUsername: string;
  suggestedDisplayName: string;
  onComplete: () => void;
}

const COLORS = [
  '#3b82f6',
  '#06b6d4',
  '#8b5cf6',
  '#ec4899',
  '#f97316',
  '#22c55e',
  '#eab308',
  '#ef4444',
];

export function ProfileSetup({
  userId,
  suggestedUsername,
  suggestedDisplayName,
  onComplete,
}: ProfileSetupProps) {
  const [displayName, setDisplayName] = useState(suggestedDisplayName);
  const [username, setUsername] = useState(
    suggestedUsername.toLowerCase().replace(/[^a-z0-9_]/g, '')
  );
  const [avatarColor, setAvatarColor] = useState(COLORS[0]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanUsername = username.trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
    if (displayName.trim().length < 2) {
      setError('Имя должно быть не короче 2 символов.');
      return;
    }
    if (cleanUsername.length < 3) {
      setError('Username должен быть не короче 3 символов (латиница, цифры, _).');
      return;
    }

    setLoading(true);

    const { error: upsertError } = await supabase.from('profiles').upsert(
      {
        id: userId,
        username: cleanUsername,
        display_name: displayName.trim(),
        avatar_color: avatarColor,
      },
      { onConflict: 'id' }
    );

    setLoading(false);

    if (upsertError) {
      if (upsertError.message.toLowerCase().includes('duplicate')) {
        setError('Этот username уже занят. Выберите другой.');
      } else {
        setError(upsertError.message);
      }
      return;
    }

    onComplete();
  };

  return (
    <div className="relative flex min-h-[100dvh] w-full items-center justify-center overflow-y-auto bg-[#070b14] px-5 py-8 text-white">
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -left-24 -top-24 h-72 w-72 rounded-full bg-blue-600/25 blur-3xl" />
        <div className="absolute -bottom-24 -right-24 h-72 w-72 rounded-full bg-cyan-500/20 blur-3xl" />
      </div>

      <div className="relative w-full max-w-md rounded-3xl border border-white/10 bg-slate-900/70 p-6 shadow-2xl backdrop-blur-xl">
        <div className="mb-5 text-center">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl border border-white/15 bg-white/5">
            <User className="h-7 w-7 text-cyan-400" />
          </div>
          <h1 className="text-2xl font-bold">Настройте профиль</h1>
          <p className="mt-1 text-sm text-slate-400">
            Так вас будут видеть друзья в списке и на карте.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">
              Отображаемое имя
            </label>
            <div className="relative">
              <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Ваше имя"
                className="w-full rounded-2xl border border-white/10 bg-black/30 py-3 pl-10 pr-4 text-sm text-white placeholder:text-slate-500 outline-none focus:border-cyan-400/60"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">
              Username
            </label>
            <div className="relative">
              <AtSign className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="username"
                autoCapitalize="none"
                className="w-full rounded-2xl border border-white/10 bg-black/30 py-3 pl-10 pr-4 text-sm text-white placeholder:text-slate-500 outline-none focus:border-cyan-400/60"
              />
            </div>
          </div>

          <div>
            <label className="mb-2 block text-xs font-medium text-slate-300">
              Цвет аватара
            </label>
            <div className="flex flex-wrap gap-2">
              {COLORS.map((color) => (
                <button
                  key={color}
                  type="button"
                  onClick={() => setAvatarColor(color)}
                  style={{ backgroundColor: color }}
                  className={`h-9 w-9 rounded-full border-2 transition ${
                    avatarColor === color
                      ? 'scale-110 border-white shadow-lg'
                      : 'border-transparent opacity-75 hover:opacity-100'
                  }`}
                />
              ))}
            </div>
          </div>

          {error && (
            <div className="flex items-start gap-2 rounded-2xl border border-red-500/30 bg-red-500/10 px-3.5 py-3 text-xs text-red-300">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-blue-500 to-cyan-400 py-3.5 text-sm font-bold text-slate-950 shadow-[0_8px_30px_rgba(56,189,248,0.35)] transition hover:brightness-110 active:scale-[0.99] disabled:opacity-60"
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Сохраняем…
              </>
            ) : (
              <>
                Перейти к карте
                <ArrowRight className="h-4 w-4" />
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  );
}
