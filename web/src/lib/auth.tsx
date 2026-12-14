import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './supabase';
import type { Profile } from './types';

interface AuthState { session: Session | null; profile: Profile | null; loading: boolean; profileError: string; refresh: () => void; signOut: () => Promise<void> }
const Ctx = createContext<AuthState>({ session: null, profile: null, loading: true, profileError: '', refresh: () => {}, signOut: async () => {} });
export const useAuth = () => useContext(Ctx);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [profileError, setProfileError] = useState('');
  const [tick, setTick] = useState(0);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); if (!data.session) setLoading(false); });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => { setSession(s); if (!s) { setProfile(null); setLoading(false); } });
    return () => sub.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session) return;
    supabase.from('profiles').select('id,email,full_name,role,status,counties').eq('id', session.user.id).maybeSingle()
      .then(({ data, error }) => { setProfileError(error ? error.message : ''); setProfile((data as Profile | null) ?? null); setLoading(false); });
  }, [session, tick]);

  return <Ctx.Provider value={{ session, profile, loading, profileError, refresh: () => setTick((n) => n + 1), signOut: async () => { await supabase.auth.signOut(); } }}>{children}</Ctx.Provider>;
}
