import { createClient, type SupabaseClient } from '@supabase/supabase-js';
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anon = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
export const supabaseConfigured = Boolean(url && anon);
export const supabase: SupabaseClient | null = supabaseConfigured ? createClient(url!, anon!) : null;
// When configured: auth.signInWithPassword per role account, queries are RLS-filtered,
// realtime: supabase.channel('lab-requests').on('postgres_changes',
//   { event: 'INSERT', schema: 'public', table: 'lab_requests' }, handler).subscribe()
export async function signIn(email: string, password: string) {
  if (!supabase) throw new Error('Supabase not configured — demo mode');
  return supabase.auth.signInWithPassword({ email, password });
}
export function subscribeLabRequests(onInsert: (row: unknown) => void) {
  if (!supabase) return () => {};
  const ch = supabase.channel('lab-requests')
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'lab_requests' },
      (p: { new: unknown }) => onInsert(p.new)).subscribe();
  return () => { void supabase.removeChannel(ch); };
}
