import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { isSupabaseConfigured, serviceRoleKeyDetected, supabaseEnv } from "./env";

let client: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured) {
    return null;
  }

  client ??= createClient(supabaseEnv.url, supabaseEnv.publishableKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });

  return client;
}

export function requireSupabaseClient(): SupabaseClient {
  if (serviceRoleKeyDetected) {
    throw new Error(
      "A Supabase service-role key was detected in the client environment. " +
        "Remove it: privileged credentials must never be exposed to the browser.",
    );
  }
  const existing = getSupabaseClient();
  if (!existing) {
    throw new Error(
      "Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in your .env file.",
    );
  }
  return existing;
}

export { isSupabaseConfigured };
