import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './supabase';
import { fetchProfile, fetchZone } from './api';
import type { Profile, Zone } from './types';

interface AuthState {
  loading: boolean;
  session: Session | null;
  profile: Profile | null;
  zone: Zone | null;
  /** true si la session existe mais que le profil est inaccessible (compte suspendu). */
  blocked: boolean;
  refreshProfile: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

const CACHE_KEY = 'yiri.me';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [zone, setZone] = useState<Zone | null>(null);
  const [blocked, setBlocked] = useState(false);

  const load = useCallback(async (s: Session | null) => {
    setSession(s);
    if (!s) {
      setProfile(null);
      setZone(null);
      setBlocked(false);
      localStorage.removeItem(CACHE_KEY);
      setLoading(false);
      return;
    }
    try {
      const p = await fetchProfile(s.user.id);
      if (!p) {
        setBlocked(true);
        setProfile(null);
      } else {
        setBlocked(false);
        setProfile(p);
        const z = await fetchZone(p.home_zone_id);
        setZone(z);
        localStorage.setItem(CACHE_KEY, JSON.stringify({ profile: p, zone: z }));
      }
    } catch {
      // Hors connexion : on repart du dernier profil connu.
      const cached = localStorage.getItem(CACHE_KEY);
      if (cached) {
        const { profile: p, zone: z } = JSON.parse(cached) as { profile: Profile; zone: Zone };
        if (p.id === s.user.id) {
          setProfile(p);
          setZone(z);
        }
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => load(data.session));
    const { data } = supabase.auth.onAuthStateChange((event, s) => {
      if (event === 'SIGNED_IN' || event === 'SIGNED_OUT' || event === 'USER_UPDATED') {
        // Laisser Supabase terminer son propre traitement avant de requêter.
        setTimeout(() => load(s), 0);
      } else if (event === 'TOKEN_REFRESHED') {
        setSession(s);
      }
    });
    return () => data.subscription.unsubscribe();
  }, [load]);

  const refreshProfile = useCallback(async () => {
    const { data } = await supabase.auth.getSession();
    await load(data.session);
  }, [load]);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
  }, []);

  return (
    <AuthContext.Provider value={{ loading, session, profile, zone, blocked, refreshProfile, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth hors AuthProvider');
  return ctx;
}

export function isModerator(p: Profile | null): boolean {
  return !!p && (p.role === 'moderateur' || p.role === 'admin');
}

export function isAdmin(p: Profile | null): boolean {
  return !!p && p.role === 'admin';
}
