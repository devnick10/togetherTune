const ALLOWED_FIELDS = new Set([
  "channel",
  "operation",
  "provider",
  "status",
  "reason",
  "errorName",
  "errorCode",
  "driftMs",
  "thresholdMs",
  "revision",
]);

const MAX_STRING_LENGTH = 120;

export type OperationalLogFields = Partial<
  Record<
    "channel" | "operation" | "provider" | "status" | "reason" | "errorName" | "errorCode",
    string
  > & {
    driftMs: number;
    thresholdMs: number;
    revision: number;
  }
>;

export type OperationalLogEntry = OperationalLogFields & {
  event: string;
  timestamp: string;
};

function cleanString(value: string): string {
  return value.replace(/\s+/g, " ").trim().slice(0, MAX_STRING_LENGTH);
}

export function buildOperationalLogEntry(
  event: string,
  fields: OperationalLogFields = {},
  now: Date = new Date(),
): OperationalLogEntry {
  const entry: OperationalLogEntry = {
    event: cleanString(event),
    timestamp: now.toISOString(),
  };
  for (const [key, value] of Object.entries(fields)) {
    if (!ALLOWED_FIELDS.has(key) || value === undefined || value === null) {
      continue;
    }
    if (typeof value === "string") {
      const cleaned = cleanString(value);
      if (cleaned.length > 0) {
        entry[key as keyof OperationalLogFields] = cleaned as never;
      }
    } else if (typeof value === "number" && Number.isFinite(value)) {
      entry[key as keyof OperationalLogFields] = value as never;
    }
  }
  return entry;
}

/**
 * Emit a structured, privacy-bounded operational event. Fields are allowlisted
 * so callers cannot accidentally log chat bodies, track titles, names, invite
 * codes, tokens, URLs, or raw provider/database error text.
 */
export function logOperationalEvent(event: string, fields: OperationalLogFields = {}): void {
  const entry = buildOperationalLogEntry(event, fields);
  console.warn(`[togethertune] ${entry.event}`, entry);
}

export function errorNameOf(error: unknown): string {
  return error instanceof Error && error.name ? error.name : "UnknownError";
}

export function errorCodeOf(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null || !("code" in error)) {
    return undefined;
  }
  const code = (error as { code: unknown }).code;
  return typeof code === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(code) ? code : undefined;
}

const REASONS: ReadonlyArray<{ pattern: RegExp; reason: string }> = [
  { pattern: /revision conflict/i, reason: "revision_conflict" },
  { pattern: /rate limit/i, reason: "rate_limited" },
  { pattern: /not a member/i, reason: "not_a_member" },
  { pattern: /room not active/i, reason: "room_inactive" },
  { pattern: /autoplay/i, reason: "autoplay_blocked" },
  { pattern: /audius/i, reason: "provider_error" },
  { pattern: /failed to fetch|network/i, reason: "network" },
  { pattern: /timed? out/i, reason: "timeout" },
  { pattern: /abort/i, reason: "aborted" },
];

export function classifyOperationalError(error: unknown): string {
  const raw = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  const normalized = raw.replaceAll("_", " ");
  return REASONS.find(({ pattern }) => pattern.test(normalized))?.reason ?? "unknown";
}
