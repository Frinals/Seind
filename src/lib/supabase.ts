import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const FALLBACK_URL = 'https://tldrkghmcmondspofttp.supabase.co';
const FALLBACK_ANON_KEY = 'sb_publishable__WJcEMWjrOYTxfdE_IzSyQ_AkrauoBj';

const supabaseUrl =
  (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ||
  FALLBACK_URL;
const supabaseAnonKey =
  (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ||
  FALLBACK_ANON_KEY;

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

// Безопасная заглушка (если вдруг ключи вообще пропадут)
const createStubClient = (): SupabaseClient => {
  const emptyAuth = {
    getSession: async () => ({ data: { session: null }, error: null }),
    getUser: async () => ({ data: { user: null }, error: null }),
    onAuthStateChange: () => ({
      data: { subscription: { unsubscribe: () => {} } },
    }),
    signOut: async () => ({ error: null }),
    signInWithPassword: async () => ({
      data: { session: null, user: null },
      error: { message: 'Supabase not configured' },
    }),
    signUp: async () => ({
      data: { session: null, user: null },
      error: { message: 'Supabase not configured' },
    }),
  };

  return new Proxy({} as SupabaseClient, {
    get(_target, prop) {
      if (prop === 'auth') return emptyAuth;
      return () =>
        Promise.resolve({
          data: null,
          error: { message: 'Supabase not configured' },
        });
    },
  });
};

export const supabase: SupabaseClient = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: { persistSession: true, autoRefreshToken: true },
    })
  : createStubClient();
