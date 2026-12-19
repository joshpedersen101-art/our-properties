import { createClient } from '@supabase/supabase-js';
import { config } from './config';

// When keys are missing the app shows a setup screen instead, so placeholders are fine here.
export const supabase = createClient(
  config.supabaseUrl || 'https://placeholder.supabase.co',
  config.supabaseAnonKey || 'placeholder',
  { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' } },
);
