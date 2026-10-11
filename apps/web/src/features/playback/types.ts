export type PlaybackStatus = "idle" | "playing" | "paused";

export interface ServerPlaybackRow {
  room_id: string;
  revision: number;
  status: PlaybackStatus;
  track_id: string | null;
  position_ms: number;
  updated_by: string | null;
  updated_at: string | null;
  server_now: string;
}

export interface PlaybackState {
  roomId: string;
  revision: number;
  status: PlaybackStatus;
  trackId: string | null;
  positionMs: number;
  updatedBy: string | null;
  updatedAt: string | null;
  /** serverNow - clientNow captured when the row was read; corrects clock skew. */
  serverTimeOffsetMs: number;
  /** Set on optimistic local state that still awaits server confirmation. */
  optimistic?: boolean;
}

export interface PlaybackCommand {
  status: PlaybackStatus;
  /** Provide to change the track; omission keeps the current track. */
  track?: string | null;
  /** Provide to seek; the playhead is replaced with this position. */
  seekTo?: number;
}

export interface UpdatePlaybackArgs {
  roomId: string;
  expectedRevision: number;
  status: PlaybackStatus;
  trackId: string | null;
  positionMs: number;
  seek: boolean;
}
