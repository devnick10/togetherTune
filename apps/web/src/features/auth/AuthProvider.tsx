import type { Session } from "@supabase/supabase-js";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";

import { getSupabaseClient, requireSupabaseClient } from "../../lib/supabase";
import {
  AuthContext,
  type AuthContextValue,
  type AuthStatus,
  type SignUpInput,
  type SignUpResult,
} from "./AuthContext";
import { SupabaseSetupNotice } from "./SupabaseSetupNotice";

export function AuthProvider({ children }: { children: ReactNode }) {
  const client = getSupabaseClient();
  const [status, setStatus] = useState<AuthStatus>("loading");
  const [session, setSession] = useState<Session | null>(null);

  useEffect(() => {
    if (!client) {
      setStatus("unauthenticated");
      return;
    }

    let active = true;

    void client.auth.getSession().then(({ data }) => {
      if (!active) return;
      setSession(data.session);
      setStatus(data.session ? "authenticated" : "unauthenticated");
    });

    const { data } = client.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setStatus(nextSession ? "authenticated" : "unauthenticated");
    });

    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, [client]);

  const signInWithPassword = useCallback(async (email: string, password: string) => {
    const { error } = await requireSupabaseClient().auth.signInWithPassword({ email, password });
    if (error) throw error;
  }, []);

  const signUp = useCallback(async (input: SignUpInput): Promise<SignUpResult> => {
    const { data, error } = await requireSupabaseClient().auth.signUp({
      email: input.email,
      password: input.password,
      options: input.displayName ? { data: { display_name: input.displayName } } : undefined,
    });
    if (error) throw error;
    return { needsEmailConfirmation: data.session === null && data.user !== null };
  }, []);

  const signOut = useCallback(async () => {
    const { error } = await requireSupabaseClient().auth.signOut();
    if (error) throw error;
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      user: session?.user ?? null,
      session,
      signInWithPassword,
      signUp,
      signOut,
    }),
    [status, session, signInWithPassword, signUp, signOut],
  );

  if (!client) {
    return <SupabaseSetupNotice />;
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
