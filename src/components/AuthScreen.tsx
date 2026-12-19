import { useState, type FormEvent } from 'react';
import { MapPin, Loader2, ArrowRight } from 'lucide-react';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { supabase } from '../lib/supabase';

interface AuthScreenProps {
  onProfileCreated: () => void;
}

export function AuthScreen({ onProfileCreated }: AuthScreenProps) {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggleMode = () => {
    setMode((m) => (m === 'signin' ? 'signup' : 'signin'));
    setError(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (mode === 'signup') {
      if (username.trim().length < 3) {
        setError('Username must be at least 3 characters.');
        return;
      }
      if (displayName.trim().length < 2) {
        setError('Please enter your display name.');
        return;
      }
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    setLoading(true);
    try {
      if (mode === 'signup') {
        const uname = username.trim().toLowerCase();
        const { error: dupError } = await supabase
          .from('profiles')
          .select('id')
          .eq('username', uname)
          .maybeSingle();
        if (dupError) throw dupError;

        const { error: signUpError } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: { username: uname, display_name: displayName.trim() },
          },
        });
        if (signUpError) throw signUpError;
        onProfileCreated();
      } else {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (signInError) throw signInError;
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Something went wrong. Try again.';
      setError(message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative flex min-h-dvh items-center justify-center overflow-hidden bg-gradient-to-br from-brand-600 via-brand-800 to-slate-950 dark:from-slate-950 dark:via-brand-950 dark:to-slate-950">
      <div className="pointer-events-none absolute -left-32 -top-32 h-96 w-96 rounded-full bg-brand-400/30 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-40 -right-24 h-[28rem] w-[28rem] rounded-full bg-cyan-400/20 blur-3xl" />

      <div className="relative z-10 mx-auto flex w-full max-w-5xl flex-col items-center gap-12 px-6 py-12 lg:flex-row lg:justify-between">
        <div className="max-w-md text-center lg:text-left">
          <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-4 py-1.5 text-sm text-white/90 backdrop-blur">
            <MapPin className="h-4 w-4" />
            Live friend locations
          </div>
          <h1 className="text-5xl font-bold tracking-tight text-white lg:text-6xl">
            Nearby
          </h1>
          <p className="mt-4 text-lg leading-relaxed text-white/80">
            See where your friends are, right now. Share your spot, find each other, meet up
            faster — all in real time on a live map.
          </p>
          <ul className="mt-8 space-y-3 text-left text-white/85">
            {[
              'Live map with friends’ real-time positions',
              'Add friends by username or email',
              'Private by default — you control sharing',
            ].map((line) => (
              <li key={line} className="flex items-start gap-3">
                <span className="mt-1 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/15">
                  <ArrowRight className="h-3 w-3 text-white" />
                </span>
                <span>{line}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="w-full max-w-md rounded-3xl border border-white/20 bg-white/10 p-8 shadow-float backdrop-blur-2xl dark:bg-slate-900/50">
          <h2 className="text-2xl font-semibold text-white">
            {mode === 'signin' ? 'Welcome back' : 'Create your account'}
          </h2>
          <p className="mt-1 text-sm text-white/70">
            {mode === 'signin'
              ? 'Sign in to see your friends on the map.'
              : 'Sign up and start sharing your spot.'}
          </p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            {mode === 'signup' && (
              <>
                <div className="space-y-1.5">
                  <Label htmlFor="displayName" className="text-white/90">
                    Display name
                  </Label>
                  <Input
                    id="displayName"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Alex Rivera"
                    required
                    maxLength={40}
                    className="border-white/20 bg-white/10 text-white placeholder:text-white/40"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="username" className="text-white/90">
                    Username
                  </Label>
                  <Input
                    id="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value.replace(/\s/g, '').toLowerCase())}
                    placeholder="alexr"
                    required
                    maxLength={24}
                    className="border-white/20 bg-white/10 text-white placeholder:text-white/40"
                  />
                </div>
              </>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="email" className="text-white/90">
                Email
              </Label>
              <Input
                id="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                required
                className="border-white/20 bg-white/10 text-white placeholder:text-white/40"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="password" className="text-white/90">
                Password
              </Label>
              <Input
                id="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                required
                minLength={6}
                className="border-white/20 bg-white/10 text-white placeholder:text-white/40"
              />
            </div>

            {error && (
              <p className="rounded-xl border border-red-300/40 bg-red-500/20 px-4 py-2.5 text-sm text-red-100">
                {error}
              </p>
            )}

            <Button
              type="submit"
              disabled={loading}
              className="h-11 w-full rounded-xl bg-white text-base font-semibold text-slate-900 hover:bg-white/90"
            >
              {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {mode === 'signin' ? 'Sign in' : 'Create account'}
            </Button>
          </form>

          <p className="mt-5 text-center text-sm text-white/70">
            {mode === 'signin' ? "Don't have an account? " : 'Already have an account? '}
            <button
              type="button"
              onClick={toggleMode}
              className="font-semibold text-white underline underline-offset-4 hover:text-white/90"
            >
              {mode === 'signin' ? 'Sign up' : 'Sign in'}
            </button>
          </p>
        </div>
      </div>
    </div>
  );
}
