import { MAX_PLAYBACK_POSITION_MS } from "@togethertune/shared";
import type { MusicTrack } from "@togethertune/shared";

import {
  AUDIUS_PROVIDER_ID,
  AUDIUS_STREAM_URL_TTL_MS,
  AudiusApiError,
  audiusCatalogKey,
  audiusStreamExpiresAt,
  audiusTrackIdFromCatalogKey,
  fetchAudiusStreamUrl,
  fetchAudiusTrack,
} from "./audiusApi";

const METADATA_TTL_MS = 30 * 60_000;

interface CachedTrack {
  track: MusicTrack;
  expiresAt: number;
}

interface CachedStream {
  url: string;
  expiresAt: number;
}

export interface AudiusStreamSource {
  url: string;
  expiresAt: number;
}

export interface AudiusResolveOptions {
  signal?: AbortSignal;
  forceRefresh?: boolean;
}

const metadataCache = new Map<string, CachedTrack>();
const streamCache = new Map<string, CachedStream>();
const pendingMetadata = new Map<string, Promise<MusicTrack | null>>();
const pendingStreams = new Map<string, Promise<AudiusStreamSource>>();
const placeholderTracks = new WeakSet<MusicTrack>();
const streamGenerations = new Map<string, number>();
let metadataEpoch = 0;
let streamEpoch = 0;

export function audiusPlaceholderTrack(catalogKey: string): MusicTrack {
  const track: MusicTrack = {
    provider: AUDIUS_PROVIDER_ID,
    catalogKey,
    title: "Audius track",
    artist: null,
    durationMs: MAX_PLAYBACK_POSITION_MS,
    artworkUrl: null,
    sourceUrl: null,
  };
  placeholderTracks.add(track);
  return track;
}

export function primeAudiusTrack(track: MusicTrack): void {
  if (
    placeholderTracks.has(track) ||
    track.provider !== AUDIUS_PROVIDER_ID ||
    !audiusTrackIdFromCatalogKey(track.catalogKey)
  ) {
    return;
  }
  metadataCache.set(track.catalogKey, {
    track,
    expiresAt: Date.now() + METADATA_TTL_MS,
  });
}

export function cachedAudiusTrack(catalogKey: string): MusicTrack | null {
  const cached = metadataCache.get(catalogKey);
  if (!cached) {
    return null;
  }
  if (cached.expiresAt <= Date.now()) {
    metadataCache.delete(catalogKey);
    return null;
  }
  return cached.track;
}

export function resolveAudiusTrackSync(catalogKey: string | null | undefined): MusicTrack | null {
  const trackId = audiusTrackIdFromCatalogKey(catalogKey);
  if (!catalogKey || !trackId) {
    return null;
  }
  return cachedAudiusTrack(catalogKey) ?? audiusPlaceholderTrack(catalogKey);
}

export async function resolveAudiusTrack(
  catalogKey: string | null | undefined,
  signal?: AbortSignal,
): Promise<MusicTrack | null> {
  const trackId = audiusTrackIdFromCatalogKey(catalogKey);
  if (!catalogKey || !trackId) {
    return null;
  }
  const cached = cachedAudiusTrack(catalogKey);
  if (cached) {
    return cached;
  }
  const pending = signal ? null : pendingMetadata.get(catalogKey);
  if (pending) {
    return pending;
  }
  const epoch = metadataEpoch;
  const request = fetchAudiusTrack(trackId, signal)
    .then((track) => {
      if (track && epoch === metadataEpoch) {
        primeAudiusTrack(track);
      }
      return track;
    })
    .finally(() => {
      if (pendingMetadata.get(catalogKey) === request) {
        pendingMetadata.delete(catalogKey);
      }
    });
  if (!signal) {
    pendingMetadata.set(catalogKey, request);
  }
  return request;
}

function bumpStreamGeneration(catalogKey: string): number {
  const next = (streamGenerations.get(catalogKey) ?? 0) + 1;
  streamGenerations.set(catalogKey, next);
  return next;
}

function defaultStreamExpiry(nowMs = Date.now()): number {
  return nowMs + AUDIUS_STREAM_URL_TTL_MS;
}

export async function getAudiusStream(
  catalogKey: string | null | undefined,
  options: AudiusResolveOptions = {},
): Promise<AudiusStreamSource> {
  const trackId = audiusTrackIdFromCatalogKey(catalogKey);
  if (!catalogKey || !trackId) {
    throw new AudiusApiError("Invalid Audius track.", "invalid_track");
  }

  if (options.forceRefresh) {
    streamCache.delete(catalogKey);
    bumpStreamGeneration(catalogKey);
  } else {
    const cached = streamCache.get(catalogKey);
    if (cached && cached.expiresAt > Date.now()) {
      return { url: cached.url, expiresAt: cached.expiresAt };
    }
    streamCache.delete(catalogKey);
    const pending = options.signal ? null : pendingStreams.get(catalogKey);
    if (pending) {
      return pending;
    }
  }

  const epoch = streamEpoch;
  const generation = streamGenerations.get(catalogKey) ?? 0;
  const request = fetchAudiusStreamUrl(trackId, options.signal)
    .then((url) => {
      const expiresAt = audiusStreamExpiresAt(url) ?? defaultStreamExpiry();
      const source = { url, expiresAt };
      if (epoch === streamEpoch && (streamGenerations.get(catalogKey) ?? 0) === generation) {
        streamCache.set(catalogKey, source);
      }
      return source;
    })
    .finally(() => {
      if (pendingStreams.get(catalogKey) === request) {
        pendingStreams.delete(catalogKey);
      }
    });
  if (!options.signal) {
    pendingStreams.set(catalogKey, request);
  }
  return request;
}

export async function getAudiusStreamUrl(
  catalogKey: string | null | undefined,
  signal?: AbortSignal,
): Promise<string> {
  const stream = await getAudiusStream(catalogKey, { signal });
  return stream.url;
}

export async function prepareAudiusPlayback(
  catalogKey: string | null | undefined,
  options: AudiusResolveOptions = {},
): Promise<{ track: MusicTrack; streamUrl: string; streamExpiresAt: number }> {
  const track = await resolveAudiusTrack(catalogKey, options.signal);
  if (!track) {
    throw new AudiusApiError("Audius track unavailable.", "unavailable");
  }
  const stream = await getAudiusStream(catalogKey, options);
  return { track, streamUrl: stream.url, streamExpiresAt: stream.expiresAt };
}

export function clearAudiusSessionCache(): void {
  metadataEpoch += 1;
  streamEpoch += 1;
  metadataCache.clear();
  streamCache.clear();
  pendingMetadata.clear();
  pendingStreams.clear();
  streamGenerations.clear();
}

export function audiusCatalogKeyForTrackId(trackId: string): string {
  return audiusCatalogKey(trackId);
}
