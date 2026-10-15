const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL ?? "").trim();
const supabasePublishableKey = (
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ??
  import.meta.env.VITE_SUPABASE_ANON_KEY ??
  ""
).trim();
const supabaseServiceRoleKey = (import.meta.env.VITE_SUPABASE_SERVICE_ROLE_KEY ?? "").trim();

/**
 * Decode the `role` claim from a Supabase JWT. Returns null for opaque keys
 * (modern publishable keys are not JWTs) or anything that cannot be parsed.
 */
function decodeJwtRole(key: string): string | null {
  const parts = key.split(".");
  const payloadPart = parts[1];
  if (parts.length !== 3 || !payloadPart) {
    return null;
  }
  try {
    const base64 = payloadPart.replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, "=");
    const payload: unknown = JSON.parse(atob(padded));
    if (typeof payload === "object" && payload !== null && "role" in payload) {
      const role = (payload as { role: unknown }).role;
      return typeof role === "string" ? role : null;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * True when a key is a Supabase service-role JWT. The service-role key bypasses
 * Row Level Security, so it must never be configured in a `VITE_*` variable.
 */
export function isServiceRoleKey(key: string): boolean {
  const trimmed = key.trim();
  return trimmed.length > 0 && decodeJwtRole(trimmed) === "service_role";
}

/**
 * True when any privileged credential is present in the client environment:
 * either an explicit service-role variable or a service-role JWT used as the
 * publishable key. Surfaced so the app can refuse to start rather than ship a
 * privileged key to the browser.
 */
export const serviceRoleKeyDetected =
  supabaseServiceRoleKey.length > 0 ||
  isServiceRoleKey(supabasePublishableKey) ||
  isServiceRoleKey(supabaseServiceRoleKey);

export const supabaseEnv = {
  url: supabaseUrl,
  publishableKey: supabasePublishableKey,
} as const;

export const isSupabaseConfigured =
  supabaseUrl.length > 0 && supabasePublishableKey.length > 0 && !serviceRoleKeyDetected;
