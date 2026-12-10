import type { MusicTrack } from "@togethertune/shared";

export const AUDIUS_PROVIDER_ID = "audius";
export const AUDIUS_CATALOG_PREFIX = "audius:";
export const AUDIUS_API_BASE_URL = (
  import.meta.env.VITE_AUDIUS_API_URL?.trim() || "https://api.audius.co"
).replace(/\/+$/, "");
export const AUDIUS_SOURCE_URL = "https://audius.co";
export const AUDIUS_STREAM_URL_TTL_MS = 5 * 60_000;

const AUDIUS_APP_NAME = "TogetherTune";
const AUDIUS_TRACK_ID_PATTERN = /^[A-Za-z0-9]+$/;
const AUDIUS_CATALOG_KEY_PATTERN = /^audius:[A-Za-z0-9]+$/;

export type AudiusErrorCode =
  | "unavailable"
  | "gated"
  | "rate_limited"
  | "network"
  | "server"
  | "invalid_response"
  | "invalid_track"
  | "request_failed";

export class AudiusApiError extends Error {
  constructor(
    message: string,
    readonly code: AudiusErrorCode = "request_failed",
    readonly status?: number,
  ) {
    super(message);
    this.name = "AudiusApiError";
  }
}

function apiErrorForStatus(status: number): AudiusApiError {
  if (status === 403) {
    return new AudiusApiError("Audius track gated or unavailable in your region.", "gated", status);
  }
  if (status === 404 || status === 410 || status === 451) {
    return new AudiusApiError("Audius track unavailable.", "unavailable", status);
  }
  if (status === 429) {
    return new AudiusApiError(
      "Audius rate limit reached. Try again shortly.",
      "rate_limited",
      status,
    );
  }
  if (status >= 500) {
    return new AudiusApiError(
      "Audius is temporarily unavailable. Try again shortly.",
      "server",
      status,
    );
  }
  return new AudiusApiError(`Audius request failed (${status}).`, "request_failed", status);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function stringOrNull(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function extractData(value: unknown): unknown {
  if (isRecord(value) && "data" in value) {
    return value.data;
  }
  return value;
}

async function apiFetch(path: string, signal?: AbortSignal): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(`${AUDIUS_API_BASE_URL}${path}`, {
      headers: { Accept: "application/json" },
      signal,
    });
  } catch (error) {
    if (isRecord(error) && error.name === "AbortError") {
      throw error;
    }
    throw new AudiusApiError(
      "Audius is unavailable. Check your connection and try again.",
      "network",
    );
  }
  if (!response.ok) {
    throw apiErrorForStatus(response.status);
  }
  try {
    return await response.json();
  } catch {
    throw new AudiusApiError("Audius returned an invalid response.", "invalid_response");
  }
}

export function audiusTrackIdFromCatalogKey(catalogKey: string | null | undefined): string | null {
  if (!catalogKey || !AUDIUS_CATALOG_KEY_PATTERN.test(catalogKey)) {
    return null;
  }
  return catalogKey.slice(AUDIUS_CATALOG_PREFIX.length);
}

export function isAudiusCatalogKey(value: string | null | undefined): value is string {
  return audiusTrackIdFromCatalogKey(value) !== null;
}

export function audiusCatalogKey(trackId: string): string {
  if (!AUDIUS_TRACK_ID_PATTERN.test(trackId)) {
    throw new AudiusApiError("Invalid Audius track id.", "invalid_track");
  }
  return `${AUDIUS_CATALOG_PREFIX}${trackId}`;
}

export function audiusTrackToMusicTrack(raw: unknown): MusicTrack | null {
  if (!isRecord(raw)) {
    return null;
  }
  const id = stringOrNull(raw.id);
  const title = stringOrNull(raw.title);
  const duration = raw.duration;
  if (
    !id ||
    !AUDIUS_TRACK_ID_PATTERN.test(id) ||
    !title ||
    typeof duration !== "number" ||
    !Number.isFinite(duration) ||
    duration <= 0
  ) {
    return null;
  }
  if (
    raw.is_delete === true ||
    raw.is_streamable !== true ||
    raw.is_available === false ||
    raw.is_stream_gated === true
  ) {
    return null;
  }

  const user = isRecord(raw.user) ? raw.user : null;
  const artwork = isRecord(raw.artwork) ? raw.artwork : null;
  const permalink = stringOrNull(raw.permalink);

  return {
    provider: AUDIUS_PROVIDER_ID,
    catalogKey: audiusCatalogKey(id),
    title,
    artist: stringOrNull(user?.name) ?? stringOrNull(user?.handle),
    durationMs: Math.round(duration * 1000),
    artworkUrl:
      stringOrNull(artwork?.["480x480"]) ??
      stringOrNull(artwork?.["150x150"]) ??
      stringOrNull(artwork?.["1000x1000"]),
    sourceUrl: permalink ? `${AUDIUS_SOURCE_URL}${permalink}` : null,
  };
}

export async function searchAudiusTracks(
  query: string,
  options: { signal?: AbortSignal; limit?: number } = {},
): Promise<MusicTrack[]> {
  const trimmed = query.trim();
  if (trimmed.length === 0) {
    return [];
  }
  if (trimmed.length > 100) {
    throw new AudiusApiError(
      "Audius search queries must be 100 characters or fewer.",
      "request_failed",
    );
  }
  const limit = Math.max(1, Math.min(20, Math.round(options.limit ?? 8)));
  const params = new URLSearchParams({
    query: trimmed,
    limit: String(limit),
    app_name: AUDIUS_APP_NAME,
  });
  const data = extractData(await apiFetch(`/v1/tracks/search?${params}`, options.signal));
  if (!Array.isArray(data)) {
    throw new AudiusApiError("Audius returned an invalid search response.", "invalid_response");
  }
  const tracks: MusicTrack[] = [];
  for (const item of data) {
    const track = audiusTrackToMusicTrack(item);
    if (track) {
      tracks.push(track);
    }
  }
  return tracks;
}

export async function fetchAudiusTrack(
  trackId: string,
  signal?: AbortSignal,
): Promise<MusicTrack | null> {
  if (!AUDIUS_TRACK_ID_PATTERN.test(trackId)) {
    return null;
  }
  const params = new URLSearchParams({ app_name: AUDIUS_APP_NAME });
  const data = extractData(
    await apiFetch(`/v1/tracks/${encodeURIComponent(trackId)}?${params}`, signal),
  );
  const record = Array.isArray(data) ? data[0] : data;
  return audiusTrackToMusicTrack(record);
}

export async function fetchAudiusStreamUrl(trackId: string, signal?: AbortSignal): Promise<string> {
  if (!AUDIUS_TRACK_ID_PATTERN.test(trackId)) {
    throw new AudiusApiError("Invalid Audius track id.", "invalid_track");
  }
  const params = new URLSearchParams({
    no_redirect: "true",
    app_name: AUDIUS_APP_NAME,
  });
  const data = extractData(
    await apiFetch(`/v1/tracks/${encodeURIComponent(trackId)}/stream?${params}`, signal),
  );
  const url = stringOrNull(data);
  if (!url) {
    throw new AudiusApiError("Audius did not return a stream URL.", "unavailable");
  }
  return url;
}

export function audiusStreamExpiresAt(streamUrl: string): number | null {
  let url: URL;
  try {
    url = new URL(streamUrl);
  } catch {
    return null;
  }
  const signature = url.searchParams.get("signature");
  if (!signature) {
    return null;
  }
  try {
    const outer = JSON.parse(signature) as unknown;
    if (!isRecord(outer) || typeof outer.data !== "string") {
      return null;
    }
    const inner = JSON.parse(outer.data) as unknown;
    if (!isRecord(inner) || typeof inner.timestamp !== "number") {
      return null;
    }
    return inner.timestamp + AUDIUS_STREAM_URL_TTL_MS;
  } catch {
    return null;
  }
}

export function isAudiusStreamUrlFresh(streamUrl: string, nowMs = Date.now()): boolean {
  const expiresAt = audiusStreamExpiresAt(streamUrl);
  return expiresAt !== null && expiresAt > nowMs;
}
