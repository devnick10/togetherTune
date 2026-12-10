export interface PlaylistTrack {
  id: string;
  position: number;
  provider: string;
  catalogKey: string;
  title: string | null;
  artist: string | null;
  durationMs: number | null;
  artworkUrl: string | null;
  addedBy: string | null;
  addedByName: string | null;
  createdAt: string;
}

export interface Playlist {
  id: string;
  name: string;
  createdBy: string | null;
  createdByName: string | null;
  createdAt: string;
  updatedAt: string;
  tracks: PlaylistTrack[];
}

export interface PlaylistSnapshot {
  revision: number;
  playlists: Playlist[];
}

export function sortPlaylistTracks(tracks: readonly PlaylistTrack[]): PlaylistTrack[] {
  return [...tracks].sort((a, b) => {
    if (a.position !== b.position) {
      return a.position - b.position;
    }
    const byCreated = a.createdAt.localeCompare(b.createdAt);
    if (byCreated !== 0) {
      return byCreated;
    }
    return a.id.localeCompare(b.id);
  });
}

export function sortPlaylists(playlists: readonly Playlist[]): Playlist[] {
  return [...playlists].sort((a, b) => {
    const byCreated = b.createdAt.localeCompare(a.createdAt);
    if (byCreated !== 0) {
      return byCreated;
    }
    return a.id.localeCompare(b.id);
  });
}

export function orderedPlaylistTrackIds(tracks: readonly PlaylistTrack[]): string[] {
  return sortPlaylistTracks(tracks).map((track) => track.id);
}

export function movePlaylistTrack(
  tracks: readonly PlaylistTrack[],
  trackId: string,
  delta: -1 | 1,
): PlaylistTrack[] | null {
  const ordered = sortPlaylistTracks(tracks);
  const index = ordered.findIndex((track) => track.id === trackId);
  if (index === -1) {
    return null;
  }
  const target = index + delta;
  if (target < 0 || target >= ordered.length) {
    return null;
  }
  const next = [...ordered];
  const [moved] = next.splice(index, 1);
  if (!moved) {
    return null;
  }
  next.splice(target, 0, moved);
  return next;
}
