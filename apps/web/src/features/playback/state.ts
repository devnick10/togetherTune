import { MAX_PLAYBACK_POSITION_MS, getSampleTrack } from "@togethertune/shared";

import type {
  PlaybackCommand,
  PlaybackState,
  ServerPlaybackRow,
  UpdatePlaybackArgs,
} from "./types";

export function normalizeServerRow(row: ServerPlaybackRow): PlaybackState {
  const offset =
    typeof row.server_now === "string" && !Number.isNaN(Date.parse(row.server_now))
      ? Date.parse(row.server_now) - Date.now()
      : 0;

  return {
    roomId: row.room_id,
    revision: row.revision,
    status: row.status,
    trackId: row.track_id,
    positionMs: row.position_ms,
    updatedBy: row.updated_by,
    updatedAt: row.updated_at,
    serverTimeOffsetMs: offset,
  };
}

export function idleState(roomId: string): PlaybackState {
  return {
    roomId,
    revision: 0,
    status: "idle",
    trackId: null,
    positionMs: 0,
    updatedBy: null,
    updatedAt: null,
    serverTimeOffsetMs: 0,
  };
}

/**
 * Translate a user command into the RPC arguments, validated against the
 * current authoritative state. Mirrors the SQL invariants in
 * `public.update_room_playback`.
 */
export function buildUpdateArgs(
  state: PlaybackState,
  command: PlaybackCommand,
): UpdatePlaybackArgs {
  const changingTrack = command.track !== undefined;
  const changingPosition = command.seekTo !== undefined;

  if (changingTrack) {
    if (command.track == null || !getSampleTrack(command.track)) {
      throw new Error("invalid_track");
    }
  } else if (!state.trackId && command.status !== "idle") {
    throw new Error("invalid_track");
  }

  if (changingPosition && (command.seekTo! < 0 || command.seekTo! > MAX_PLAYBACK_POSITION_MS)) {
    throw new Error("invalid_position");
  }

  return {
    roomId: state.roomId,
    expectedRevision: state.revision,
    status: command.status,
    trackId: changingTrack ? command.track! : state.trackId,
    positionMs: changingPosition ? command.seekTo! : changingTrack ? 0 : state.positionMs,
    seek: changingPosition,
  };
}

/**
 * The optimistic state expected once the server confirms the update.
 * Revision is one ahead of the revision we built on.
 */
export function anticipatedState(state: PlaybackState, args: UpdatePlaybackArgs): PlaybackState {
  let positionMs = args.positionMs;
  if (args.seek || args.trackId !== state.trackId) {
    positionMs = args.positionMs;
  } else if (args.status === "playing" && state.status === "playing") {
    positionMs = state.positionMs;
  }

  return {
    roomId: state.roomId,
    revision: state.revision + 1,
    status: args.status,
    trackId: args.trackId,
    positionMs,
    updatedBy: null,
    updatedAt: new Date().toISOString(),
    serverTimeOffsetMs: 0,
    optimistic: true,
  };
}

/**
 * Accept a realtime event only if its revision is strictly newer than the
 * state we hold; stale or out-of-order events are ignored.
 */
export function isNewerRevision(state: PlaybackState, eventRevision: number): boolean {
  return eventRevision > state.revision;
}

/** Compare the fields that represent authoritative content, ignoring UI concerns. */
export function samePlayback(a: PlaybackState, b: PlaybackState): boolean {
  return (
    a.revision === b.revision &&
    a.status === b.status &&
    a.trackId === b.trackId &&
    a.positionMs === b.positionMs
  );
}

/**
 * Estimate the current playhead. While playing, extrapolate for drift using
 * the server anchor corrected for clock skew; cap at the track duration.
 */
export function estimatedPosition(state: PlaybackState, nowMs: number): number {
  if (state.status !== "playing" || !state.updatedAt) {
    return Math.max(0, state.positionMs);
  }

  const anchoredAt = Date.parse(state.updatedAt) - state.serverTimeOffsetMs;
  const elapsed = nowMs - anchoredAt;
  if (elapsed <= 0) {
    return Math.max(0, state.positionMs);
  }

  const track = getSampleTrack(state.trackId);
  const estimated = state.positionMs + elapsed;
  const cap = track ? track.durationMs : MAX_PLAYBACK_POSITION_MS;
  return Math.max(0, Math.min(cap, estimated));
}
