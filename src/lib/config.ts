// The Supabase project address and its *publishable* (anon) key. Both are meant to be public: every
// visitor's browser receives them, and Row Level Security in the database protects the data.
// They come from GitHub repository secrets at build time (see README). Never put the secret /
// service_role key anywhere in this app.
export const config = {
  supabaseUrl: (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() || '',
  supabaseAnonKey: (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() || '',
};

export const missingConfig = [
  !config.supabaseUrl && 'VITE_SUPABASE_URL',
  !config.supabaseAnonKey && 'VITE_SUPABASE_ANON_KEY',
].filter(Boolean) as string[];

export const APP_NAME = 'Our Properties';
