import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const configured = Boolean(url && key);
// The anon key is public by design. All access is limited by row-level security in the database.
export const supabase = createClient(url ?? 'http://localhost:54321', key ?? 'missing-key');
