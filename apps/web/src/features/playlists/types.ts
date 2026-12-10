export interface PlaylistRawTrack {
  id: string;
  position: number;
  provider: string;
  catalog_key: string;
  title: string | null;
  artist: string | null;
  duration_ms: number | null;
  artwork_url: string | null;
  added_by: string | null;
  added_by_name: string | null;
  created_at: string;
}

export interface PlaylistRaw {
  id: string;
  name: string;
  created_by: string | null;
  created_by_name: string | null;
  created_at: string;
  updated_at: string;
  tracks: PlaylistRawTrack[];
}

export interface PlaylistRawSnapshot {
  revision: number;
  playlists: PlaylistRaw[];
}
