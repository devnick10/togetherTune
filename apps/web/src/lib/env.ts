const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL ?? "").trim();
const supabasePublishableKey = (
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ??
  import.meta.env.VITE_SUPABASE_ANON_KEY ??
  ""
).trim();

export const supabaseEnv = {
  url: supabaseUrl,
  publishableKey: supabasePublishableKey,
} as const;

export const isSupabaseConfigured = supabaseUrl.length > 0 && supabasePublishableKey.length > 0;
