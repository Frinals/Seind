import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

// Заглушка, чтобы приложение не падало, если переменные не заданы
const createStubClient = (): SupabaseClient => {
  const handler = {
    get: () => () => Promise.resolve({ data: null, error: { message: 'Supabase not configured' } }),
  };
  return new Proxy({} as SupabaseClient, handler);
};

export const supabase: SupabaseClient = isSupabaseConfigured
  ? createClient(supabaseUrl!, supabaseAnonKey!, {
      auth: { persistSession: true, autoRefreshToken: true },
    })
  : createStubClient();

if (!isSupabaseConfigured) {
  console.warn(
    '⚠️ Supabase не настроен. Добавьте VITE_SUPABASE_URL и VITE_SUPABASE_ANON_KEY в секреты GitHub Actions.'
  );
}
