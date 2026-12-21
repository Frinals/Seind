import { useState, type FormEvent } from 'react';
import {
  MapPin,
  Mail,
  Lock,
  Eye,
  EyeOff,
  User,
  ArrowRight,
  Loader2,
  Users,
  ShieldCheck,
  Navigation,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import { supabase } from '../lib/supabase';

export interface AuthScreenProps {
  onProfileCreated: () => void;
}

type Mode = 'signin' | 'signup';

export function AuthScreen({ onProfileCreated }: AuthScreenProps) {
  const [mode, setMode] = useState<Mode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const switchMode = (next: Mode) => {
    setMode(next);
    setError(null);
    setInfo(null);
  };

  const translateError = (msg: string): string => {
    const lower = msg.toLowerCase();
    if (lower.includes('invalid login credentials')) {
      return 'Неверный email или пароль. Если вы здесь впервые — переключитесь на «Регистрация».';
    }
    if (lower.includes('user already registered')) {
      return 'Этот email уже зарегистрирован. Войдите в аккаунт.';
    }
    if (lower.includes('email not confirmed')) {
      return 'Email не подтверждён. Подтвердите его в письме или отключите подтверждение в Supabase.';
    }
    if (lower.includes('password should be at least')) {
      return 'Пароль должен быть не короче 6 символов.';
    }
    if (lower.includes('unable to validate email')) {
      return 'Некорректный email.';
    }
    if (lower.includes('rate limit')) {
      return 'Слишком много попыток. Подождите немного и повторите.';
    }
    if (lower.includes('failed to fetch') || lower.includes('network')) {
      return 'Нет соединения с сервером. Проверьте интернет.';
    }
    return msg;
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !password) {
      setError('Заполните email и пароль.');
      return;
    }

    if (mode === 'signup') {
      const cleanUsername = username.trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
      if (cleanUsername.length < 3) {
        setError('Имя пользователя (username) — минимум 3 символа (латиница, цифры, _).');
        return;
      }
      if (displayName.trim().length < 2) {
        setError('Укажите отображаемое имя (минимум 2 символа).');
        return;
      }
      if (password.length < 6) {
        setError('Пароль должен быть минимум 6 символов.');
        return;
      }
    }

    setLoading(true);

    try {
      if (mode === 'signin') {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password,
        });
        if (signInError) {
          setError(translateError(signInError.message));
          return;
        }
        onProfileCreated();
      } else {
        const cleanUsername = username.trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
          options: {
            data: {
              username: cleanUsername,
              display_name: displayName.trim(),
            },
          },
        });

        if (signUpError) {
          setError(translateError(signUpError.message));
          return;
        }

        if (data.session) {
          onProfileCreated();
        } else {
          setInfo(
            'Аккаунт создан! Если вход не произошёл сразу, подтвердите email или отключите Confirm email в Supabase → Authentication → Providers → Email.'
          );
        }
      }
    } catch (err) {
      setError(err instanceof Error ? translateError(err.message) : 'Неизвестная ошибка');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative h-[100dvh] w-full overflow-y-auto overflow-x-hidden bg-[#070b14] text-white">
      {/* Фоновые свечения */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -left-24 -top-24 h-72 w-72 rounded-full bg-blue-600/25 blur-3xl" />
        <div className="absolute -right-24 top-32 h-72 w-72 rounded-full bg-cyan-500/20 blur-3xl" />
        <div className="absolute -bottom-24 left-1/3 h-72 w-72 rounded-full bg-indigo-600/20 blur-3xl" />
      </div>

      <div className="relative mx-auto flex min-h-full w-full max-w-md flex-col justify-center px-5 py-8 pb-12">
        {/* Логотип и заголовок */}
        <div className="mb-7 text-center">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl border border-white/15 bg-gradient-to-br from-blue-500 to-cyan-400 shadow-[0_10px_40px_rgba(56,189,248,0.35)]">
            <MapPin className="h-8 w-8 text-white" />
          </div>

          <div className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-[11px] font-medium text-cyan-300 backdrop-blur">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
            Live-карта друзей
          </div>

          <h1 className="mt-3 text-4xl font-extrabold tracking-tight">
            Seind
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-300">
            Смотри, где сейчас друзья, делись геолокацией и встречайтесь быстрее — в реальном времени.
          </p>
        </div>

        {/* Преимущества */}
        <div className="mb-6 grid grid-cols-3 gap-2">
          <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-3 text-center backdrop-blur">
            <Navigation className="mx-auto mb-1.5 h-5 w-5 text-cyan-400" />
            <p className="text-[11px] font-medium text-slate-200">Реальное время</p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-3 text-center backdrop-blur">
            <Users className="mx-auto mb-1.5 h-5 w-5 text-blue-400" />
            <p className="text-[11px] font-medium text-slate-200">Круг друзей</p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-3 text-center backdrop-blur">
            <ShieldCheck className="mx-auto mb-1.5 h-5 w-5 text-emerald-400" />
            <p className="text-[11px] font-medium text-slate-200">Приватность</p>
          </div>
        </div>

        {/* Карточка формы */}
        <div className="rounded-3xl border border-white/10 bg-slate-900/70 p-5 shadow-2xl backdrop-blur-xl">
          {/* Переключатель Вход / Регистрация */}
          <div className="mb-5 grid grid-cols-2 rounded-2xl bg-black/40 p-1">
            <button
              type="button"
              onClick={() => switchMode('signin')}
              className={`rounded-xl py-2.5 text-sm font-semibold transition ${
                mode === 'signin'
                  ? 'bg-white text-slate-950 shadow'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Вход
            </button>
            <button
              type="button"
              onClick={() => switchMode('signup')}
              className={`rounded-xl py-2.5 text-sm font-semibold transition ${
                mode === 'signup'
                  ? 'bg-white text-slate-950 shadow'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Регистрация
            </button>
          </div>

          <h2 className="text-xl font-bold">
            {mode === 'signin' ? 'С возвращением' : 'Создать аккаунт'}
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            {mode === 'signin'
              ? 'Войдите, чтобы увидеть друзей на карте.'
              : 'Заполните данные — и вы сразу попадёте на карту.'}
          </p>

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            {mode === 'signup' && (
              <>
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
                      placeholder="Например, Максим"
                      autoComplete="name"
                      className="w-full rounded-2xl border border-white/10 bg-black/30 py-3 pl-10 pr-4 text-sm text-white placeholder:text-slate-500 outline-none transition focus:border-cyan-400/60 focus:ring-2 focus:ring-cyan-400/20"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">
                    Имя пользователя (@username)
                  </label>
                  <div className="relative">
                    <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-slate-400">
                      @
                    </span>
                    <input
                      type="text"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="maksim"
                      autoCapitalize="none"
                      autoCorrect="off"
                      className="w-full rounded-2xl border border-white/10 bg-black/30 py-3 pl-8 pr-4 text-sm text-white placeholder:text-slate-500 outline-none transition focus:border-cyan-400/60 focus:ring-2 focus:ring-cyan-400/20"
                    />
                  </div>
                </div>
              </>
            )}

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Email
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  autoComplete="email"
                  autoCapitalize="none"
                  className="w-full rounded-2xl border border-white/10 bg-black/30 py-3 pl-10 pr-4 text-sm text-white placeholder:text-slate-500 outline-none transition focus:border-cyan-400/60 focus:ring-2 focus:ring-cyan-400/20"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Пароль
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Минимум 6 символов"
                  autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                  className="w-full rounded-2xl border border-white/10 bg-black/30 py-3 pl-10 pr-11 text-sm text-white placeholder:text-slate-500 outline-none transition focus:border-cyan-400/60 focus:ring-2 focus:ring-cyan-400/20"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-white"
                  aria-label="Показать пароль"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {error && (
              <div className="flex items-start gap-2 rounded-2xl border border-red-500/30 bg-red-500/10 px-3.5 py-3 text-xs text-red-300">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {info && (
              <div className="flex items-start gap-2 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-3 text-xs text-emerald-300">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{info}</span>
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
                  Подождите…
                </>
              ) : (
                <>
                  {mode === 'signin' ? 'Войти' : 'Зарегистрироваться'}
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </form>

          <p className="mt-4 text-center text-xs text-slate-400">
            {mode === 'signin' ? 'Нет аккаунта? ' : 'Уже есть аккаунт? '}
            <button
              type="button"
              onClick={() => switchMode(mode === 'signin' ? 'signup' : 'signin')}
              className="font-semibold text-cyan-400 hover:underline"
            >
              {mode === 'signin' ? 'Создать бесплатно' : 'Войти'}
            </button>
          </p>
        </div>

        <p className="mt-5 text-center text-[11px] leading-relaxed text-slate-500">
          Ваше местоположение видят только друзья. Передачу геолокации можно выключить в любой момент.
        </p>
      </div>
    </div>
  );
}
