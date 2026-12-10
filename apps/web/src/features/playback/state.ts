import { MAX_PLAYBACK_POSITION_MS } from "@togethertune/shared";
import type { MusicTrack } from "@togethertune/shared";

import type {
  PlaybackCommand,
  PlaybackState,
  ServerPlaybackRow,
  UpdatePlaybackArgs,
} from "./types";

/** Healthy local drift target while playing, used for the visible sync status. */
export const PLAYBACK_SYNC_TOLERANCE_MS = 1_000;
/** Hard threshold that triggers a local seek back to the authoritative estimate. */
export const PLAYBACK_DRIFT_CORRECTION_MS = 2_000;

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

export type TrackResolver = (trackId: string) => MusicTrack | null;

/**
 * Translate a user command into the RPC arguments, validated against the
 * current authoritative state and the registered track catalog. Mirrors the
 * SQL invariants in `public.update_room_playback`.
 */
export function buildUpdateArgs(
  state: PlaybackState,
  command: PlaybackCommand,
  resolveTrack: TrackResolver,
): UpdatePlaybackArgs {
  const changingTrack = command.track !== undefined;
  const changingPosition = command.seekTo !== undefined;

  if (changingTrack) {
    if (command.track == null || !resolveTrack(command.track)) {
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

export interface AdoptionDecision {
  /** Whether the incoming event should replace the current state. */
  adopt: boolean;
  /** True when the event is the echo of the caller's own optimistic write. */
  isOwnEcho: boolean;
}

/**
 * Decide whether a realtime event should replace the current state.
 *
 * Realtime can deliver events out of order relative to an optimistic write or
 * a reconnect resync. We never let an event move the playhead backwards:
 *  * An event matching the in-flight optimistic write is our own echo.
 *  * A strictly older revision is ignored.
 *  * An equal revision with identical content is a duplicate, ignored.
 *  * Anything else (newer, or equal-revision but different content from a
 *    concurrent claimant) is adopted.
 */
export function shouldAdoptEvent(
  current: PlaybackState | null,
  optimistic: PlaybackState | null,
  next: PlaybackState,
): AdoptionDecision {
  if (optimistic && samePlayback(next, optimistic)) {
    return { adopt: true, isOwnEcho: true };
  }
  if (current && next.revision < current.revision) {
    return { adopt: false, isOwnEcho: false };
  }
  if (current && next.revision === current.revision && samePlayback(next, current)) {
    return { adopt: false, isOwnEcho: false };
  }
  return { adopt: true, isOwnEcho: false };
}

/**
 * Decide whether an RPC response may be applied. The HTTP response for our own
 * write can resolve after a newer state has already been adopted (from the
 * realtime channel); committing it would regress the playhead, so we only
 * apply the response when it is not older than the state we already hold.
 */
export function shouldCommitRpcResult(
  current: PlaybackState | null,
  committed: PlaybackState,
): boolean {
  if (!current) {
    return true;
  }
  if (committed.revision < current.revision) {
    return false;
  }
  if (committed.revision === current.revision && !samePlayback(committed, current)) {
    return false;
  }
  return true;
}

/**
 * Estimate the current playhead. While playing, extrapolate for drift using
 * the server anchor corrected for clock skew; cap at the known track duration,
 * or the global maximum when the provider has not supplied one.
 */
export function estimatedPosition(
  state: PlaybackState,
  nowMs: number,
  durationMs?: number | null,
): number {
  if (state.status !== "playing" || !state.updatedAt) {
    return Math.max(0, state.positionMs);
  }

  const anchoredAt = Date.parse(state.updatedAt) - state.serverTimeOffsetMs;
  const elapsed = nowMs - anchoredAt;
  if (elapsed <= 0) {
    return Math.max(0, state.positionMs);
  }

  const estimated = state.positionMs + elapsed;
  const cap = durationMs && durationMs > 0 ? durationMs : MAX_PLAYBACK_POSITION_MS;
  return Math.max(0, Math.min(cap, estimated));
}

/** Positive drift means the local adapter is ahead of the authoritative estimate. */
export function playbackDriftMs(expectedPositionMs: number, actualPositionMs: number): number {
  return Math.round(actualPositionMs - expectedPositionMs);
}

export function shouldCorrectPlaybackDrift(driftMs: number): boolean {
  return Math.abs(driftMs) > PLAYBACK_DRIFT_CORRECTION_MS;
}

export function playbackSyncLabel(driftMs: number | null): "In sync" | "Resyncing" | null {
  if (driftMs === null) {
    return null;
  }
  return Math.abs(driftMs) <= PLAYBACK_SYNC_TOLERANCE_MS ? "In sync" : "Resyncing";
}

/**
 * Pausing must snapshot the current playhead; the server deliberately keeps
 * play/pause non-moving, so the client sends the estimated position as a seek.
 */
export function pausePlaybackCommand(
  state: PlaybackState,
  nowMs: number,
  durationMs?: number | null,
): PlaybackCommand {
  if (state.status !== "playing") {
    return { status: "paused" };
  }
  const positionMs = Math.round(estimatedPosition(state, nowMs, durationMs));
  return positionMs > 0 ? { status: "paused", seekTo: positionMs } : { status: "paused" };
}
