import type { PlaylistSnapshot } from "@togethertune/shared";

import type { PlaylistRaw, PlaylistRawSnapshot, PlaylistRawTrack } from "./types";

function optionalString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function parsePlaylistTrack(
  raw: unknown,
): PlaylistSnapshot["playlists"][number]["tracks"][number] | null {
  if (!raw || typeof raw !== "object") {
    return null;
  }
  const track = raw as PlaylistRawTrack;
  if (typeof track.id !== "string" || track.id.length === 0) {
    return null;
  }
  if (
    typeof track.position !== "number" ||
    !Number.isInteger(track.position) ||
    track.position < 1
  ) {
    return null;
  }
  if (typeof track.provider !== "string" || track.provider.length === 0) {
    return null;
  }
  if (typeof track.catalog_key !== "string" || track.catalog_key.length === 0) {
    return null;
  }
  if (track.title !== null && (typeof track.title !== "string" || track.title.length === 0)) {
    return null;
  }
  if (
    track.duration_ms !== null &&
    (typeof track.duration_ms !== "number" ||
      !Number.isInteger(track.duration_ms) ||
      track.duration_ms <= 0)
  ) {
    return null;
  }
  if (typeof track.created_at !== "string" || track.created_at.length === 0) {
    return null;
  }
  return {
    id: track.id,
    position: track.position,
    provider: track.provider,
    catalogKey: track.catalog_key,
    title: track.title,
    artist: optionalString(track.artist),
    durationMs: track.duration_ms,
    artworkUrl: optionalString(track.artwork_url),
    addedBy: optionalString(track.added_by),
    addedByName: optionalString(track.added_by_name),
    createdAt: track.created_at,
  };
}

function parsePlaylist(raw: unknown): PlaylistSnapshot["playlists"][number] | null {
  if (!raw || typeof raw !== "object") {
    return null;
  }
  const playlist = raw as PlaylistRaw;
  if (typeof playlist.id !== "string" || playlist.id.length === 0) {
    return null;
  }
  if (typeof playlist.name !== "string" || playlist.name.length === 0) {
    return null;
  }
  if (typeof playlist.created_at !== "string" || playlist.created_at.length === 0) {
    return null;
  }
  if (typeof playlist.updated_at !== "string" || playlist.updated_at.length === 0) {
    return null;
  }
  if (!Array.isArray(playlist.tracks)) {
    return null;
  }
  const tracks = [];
  for (const item of playlist.tracks) {
    const track = parsePlaylistTrack(item);
    if (!track) {
      return null;
    }
    tracks.push(track);
  }
  return {
    id: playlist.id,
    name: playlist.name,
    createdBy: optionalString(playlist.created_by),
    createdByName: optionalString(playlist.created_by_name),
    createdAt: playlist.created_at,
    updatedAt: playlist.updated_at,
    tracks,
  };
}

export function parsePlaylistSnapshot(raw: unknown): PlaylistSnapshot | null {
  if (!raw || typeof raw !== "object") {
    return null;
  }
  const snapshot = raw as Partial<PlaylistRawSnapshot>;
  if (
    typeof snapshot.revision !== "number" ||
    !Number.isInteger(snapshot.revision) ||
    snapshot.revision < 0
  ) {
    return null;
  }
  if (!Array.isArray(snapshot.playlists)) {
    return null;
  }
  const playlists = [];
  for (const item of snapshot.playlists) {
    const playlist = parsePlaylist(item);
    if (!playlist) {
      return null;
    }
    playlists.push(playlist);
  }
  return { revision: snapshot.revision, playlists };
}
