import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || '';
const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY || '';

if (!supabaseUrl || !supabaseKey) {
  console.warn('Supabase credentials not configured');
}

const isVitest = import.meta.env.MODE === 'test';

export const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: {
    autoRefreshToken: !isVitest,
    persistSession: !isVitest,
    ...(isVitest ? { storageKey: `nemi-vitest-${Math.random().toString(36).slice(2)}` } : {}),
  },
});
