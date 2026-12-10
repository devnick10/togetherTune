import { describe, expect, it } from "vitest";

import { SAMPLE_TRACKS, sampleTrackToMusicTrack } from "@togethertune/shared";
import type { MusicTrack } from "@togethertune/shared";

import {
  anticipatedState,
  buildUpdateArgs,
  estimatedPosition,
  idleState,
  isNewerRevision,
  normalizeServerRow,
  pausePlaybackCommand,
  playbackDriftMs,
  playbackSyncLabel,
  PLAYBACK_DRIFT_CORRECTION_MS,
  shouldAdoptEvent,
  shouldCommitRpcResult,
  shouldCorrectPlaybackDrift,
} from "./state";
import type { PlaybackState, ServerPlaybackRow } from "./types";

const ROOM = "11111111-1111-1111-1111-111111111111";
const USER = "22222222-2222-2222-2222-222222222222";

const EXTERNAL_TRACK: MusicTrack = {
  provider: "external",
  catalogKey: "external:track:1",
  title: "External track",
  artist: "External artist",
  durationMs: 180_000,
  artworkUrl: null,
};

function resolveTrack(trackId: string): MusicTrack | null {
  const sample = SAMPLE_TRACKS.find((track) => track.id === trackId);
  if (sample) {
    return sampleTrackToMusicTrack(sample);
  }
  return trackId === EXTERNAL_TRACK.catalogKey ? EXTERNAL_TRACK : null;
}

function row(overrides: Partial<ServerPlaybackRow> = {}): ServerPlaybackRow {
  return {
    room_id: ROOM,
    revision: 0,
    status: "idle",
    track_id: null,
    position_ms: 0,
    updated_by: null,
    updated_at: null,
    server_now: new Date().toISOString(),
    ...overrides,
  };
}

function state(overrides: Partial<PlaybackState> = {}): PlaybackState {
  return {
    roomId: ROOM,
    revision: 0,
    status: "idle",
    trackId: null,
    positionMs: 0,
    updatedBy: null,
    updatedAt: null,
    serverTimeOffsetMs: 0,
    ...overrides,
  };
}

describe("normalizeServerRow", () => {
  it("maps snake_case server fields into camelCase state", () => {
    const result = normalizeServerRow(
      row({
        revision: 4,
        status: "playing",
        track_id: "sample-tone-440",
        position_ms: 12_345,
        updated_by: USER,
      }),
    );
    expect(result).toMatchObject({
      roomId: ROOM,
      revision: 4,
      status: "playing",
      trackId: "sample-tone-440",
      positionMs: 12_345,
      updatedBy: USER,
    });
  });

  it("computes the server/client clock offset", () => {
    const serverNow = new Date(Date.now() + 5_000).toISOString();
    expect(normalizeServerRow(row({ server_now: serverNow })).serverTimeOffsetMs).toBeGreaterThan(
      0,
    );
    expect(normalizeServerRow(row({ server_now: "not-a-date" })).serverTimeOffsetMs).toBe(0);
  });
});

describe("idleState", () => {
  it("starts at revision 0 with no track", () => {
    expect(idleState(ROOM)).toEqual(state());
  });
});

describe("buildUpdateArgs", () => {
  it("play on a room with a track keeps the track and position", () => {
    const args = buildUpdateArgs(
      state({ revision: 3, status: "paused", trackId: "sample-tone-440", positionMs: 2_000 }),
      {
        status: "playing",
      },
      resolveTrack,
    );
    expect(args).toMatchObject({
      expectedRevision: 3,
      status: "playing",
      trackId: "sample-tone-440",
      positionMs: 2_000,
      seek: false,
    });
  });

  it("a track change restarts from the supplied position", () => {
    const args = buildUpdateArgs(
      state({ revision: 1, status: "playing", trackId: "sample-tone-440", positionMs: 50_000 }),
      { status: "playing", track: "sample-tone-220" },
      resolveTrack,
    );
    expect(args).toMatchObject({ trackId: "sample-tone-220", positionMs: 0, seek: false });
  });

  it("a seek replaces the playhead and keeps the track", () => {
    const args = buildUpdateArgs(
      state({ revision: 2, status: "playing", trackId: "sample-tone-660", positionMs: 10_000 }),
      { status: "playing", seekTo: 7_777 },
      resolveTrack,
    );
    expect(args).toMatchObject({ trackId: "sample-tone-660", positionMs: 7_777, seek: true });
  });

  it("pause never moves the playhead", () => {
    const args = buildUpdateArgs(
      state({ revision: 100, status: "playing", trackId: "sample-tone-440", positionMs: 42_000 }),
      { status: "paused" },
      resolveTrack,
    );
    expect(args).toMatchObject({ positionMs: 42_000, seek: false });
  });

  it("accepts a track from any registered provider", () => {
    const args = buildUpdateArgs(
      state(),
      { status: "playing", track: EXTERNAL_TRACK.catalogKey },
      resolveTrack,
    );
    expect(args.trackId).toBe(EXTERNAL_TRACK.catalogKey);
  });

  it("rejects starting playback without a track", () => {
    expect(() => buildUpdateArgs(state(), { status: "playing" }, resolveTrack)).toThrow(
      "invalid_track",
    );
  });

  it("rejects an unknown track id", () => {
    expect(() =>
      buildUpdateArgs(state(), { status: "playing", track: "not-a-track" }, resolveTrack),
    ).toThrow("invalid_track");
  });

  it("rejects out-of-range seeks", () => {
    expect(() =>
      buildUpdateArgs(
        state({ trackId: "sample-tone-220" }),
        { status: "playing", seekTo: -1 },
        resolveTrack,
      ),
    ).toThrow("invalid_position");
  });
});

describe("anticipatedState", () => {
  it("bumps the revision by one for the optimistic update", () => {
    const next = anticipatedState(
      state({ revision: 1, status: "paused", trackId: "sample-tone-440", positionMs: 3_000 }),
      {
        roomId: ROOM,
        expectedRevision: 1,
        status: "playing",
        trackId: "sample-tone-440",
        positionMs: 3_000,
        seek: false,
      },
    );
    expect(next.revision).toBe(2);
    expect(next.status).toBe("playing");
    expect(next.optimistic).toBe(true);
  });
});

describe("isNewerRevision", () => {
  it("accepts strictly newer revisions only", () => {
    const current = state({ revision: 5 });
    expect(isNewerRevision(current, 6)).toBe(true);
    expect(isNewerRevision(current, 5)).toBe(false);
    expect(isNewerRevision(current, 4)).toBe(false);
  });
});

describe("shouldAdoptEvent", () => {
  it("treats an event matching the optimistic write as our own echo", () => {
    const optimistic = state({
      revision: 2,
      status: "playing",
      trackId: "sample-tone-440",
      positionMs: 0,
      optimistic: true,
    });
    const echo = state({
      revision: 2,
      status: "playing",
      trackId: "sample-tone-440",
      positionMs: 0,
    });
    expect(shouldAdoptEvent(state({ revision: 1 }), optimistic, echo)).toEqual({
      adopt: true,
      isOwnEcho: true,
    });
  });

  it("ignores stale events older than the current state", () => {
    const current = state({
      revision: 3,
      status: "playing",
      trackId: "sample-tone-440",
      positionMs: 10,
    });
    const stale = state({
      revision: 2,
      status: "paused",
      trackId: "sample-tone-440",
      positionMs: 5,
    });
    expect(shouldAdoptEvent(current, null, stale)).toMatchObject({ adopt: false });
  });

  it("ignores duplicate identical events", () => {
    const current = state({
      revision: 3,
      status: "paused",
      trackId: "sample-tone-440",
      positionMs: 25,
    });
    const dup = state({
      revision: 3,
      status: "paused",
      trackId: "sample-tone-440",
      positionMs: 25,
    });
    expect(shouldAdoptEvent(current, null, dup)).toMatchObject({ adopt: false });
  });

  it("adopts newer events", () => {
    const current = state({ revision: 3 });
    const next = state({
      revision: 4,
      status: "playing",
      trackId: "sample-tone-220",
      positionMs: 1,
    });
    expect(shouldAdoptEvent(current, null, next)).toMatchObject({ adopt: true, isOwnEcho: false });
  });

  it("adopts an equal-revision event with different content from a racing client", () => {
    const current = state({
      revision: 4,
      status: "playing",
      trackId: "sample-tone-440",
      positionMs: 30,
    });
    const racer = state({
      revision: 4,
      status: "paused",
      trackId: "sample-tone-440",
      positionMs: 30,
    });
    expect(shouldAdoptEvent(current, null, racer)).toMatchObject({ adopt: true });
  });
});

describe("shouldCommitRpcResult", () => {
  it("does not regress when the RPC response is older than the state we adopted", () => {
    const newer = state({
      revision: 3,
      status: "paused",
      trackId: "sample-tone-220",
      positionMs: 9,
    });
    const staleRpc = state({
      revision: 2,
      status: "paused",
      trackId: "sample-tone-220",
      positionMs: 9,
    });
    expect(shouldCommitRpcResult(newer, staleRpc)).toBe(false);
  });

  it("does not apply a same-revision response that disagrees with current content", () => {
    const current = state({
      revision: 2,
      status: "playing",
      trackId: "sample-tone-440",
      positionMs: 12,
    });
    const conflicting = state({
      revision: 2,
      status: "playing",
      trackId: "sample-tone-440",
      positionMs: 99,
    });
    expect(shouldCommitRpcResult(current, conflicting)).toBe(false);
  });

  it("commits an identical same-revision response", () => {
    const current = state({
      revision: 2,
      status: "playing",
      trackId: "sample-tone-440",
      positionMs: 12,
    });
    const echo = state({
      revision: 2,
      status: "playing",
      trackId: "sample-tone-440",
      positionMs: 12,
    });
    expect(shouldCommitRpcResult(current, echo)).toBe(true);
  });

  it("commits a strictly newer RPC response", () => {
    const current = state({ revision: 2 });
    const next = state({
      revision: 3,
      status: "playing",
      trackId: "sample-tone-660",
      positionMs: 0,
    });
    expect(shouldCommitRpcResult(current, next)).toBe(true);
  });
});

describe("estimatedPosition", () => {
  it("freezes the position while paused", () => {
    const paused = state({
      status: "paused",
      trackId: "sample-tone-440",
      positionMs: 20_000,
      updatedAt: "2026-10-12T00:00:00.000Z",
    });
    expect(estimatedPosition(paused, Date.parse("2026-10-12T00:00:30.000Z"), 120_000)).toBe(20_000);
  });

  it("extrapolates forward while playing, accounting for clock skew", () => {
    const playing = state({
      status: "playing",
      trackId: "sample-tone-440",
      positionMs: 10_000,
      updatedAt: "2026-10-12T00:00:00.000Z",
      serverTimeOffsetMs: 10_000, // server clock runs ten seconds ahead of the client
    });
    // Server wrote 00:00:00 which is client 00:00:00 minus 10s, so at client
    // 00:00:30 the server-stamped anchor is 40s old.
    expect(estimatedPosition(playing, Date.parse("2026-10-12T00:00:30.000Z"), 120_000)).toBe(
      50_000,
    );
  });

  it("never exceeds the sample track duration", () => {
    const mid = SAMPLE_TRACKS.find((track) => track.id === "sample-tone-440");
    const playing = state({
      status: "playing",
      trackId: "sample-tone-440",
      positionMs: (mid?.durationMs ?? 0) - 1_000,
      updatedAt: "2026-10-12T00:00:00.000Z",
    });
    const result = estimatedPosition(
      playing,
      Date.parse("2026-10-12T00:02:00.000Z"),
      mid?.durationMs,
    );
    expect(result).toBeLessThanOrEqual(mid?.durationMs ?? 0);
  });
});

describe("pausePlaybackCommand", () => {
  it("snapshots the estimated playhead instead of the last play anchor", () => {
    const playing = state({
      status: "playing",
      trackId: "sample-tone-440",
      positionMs: 10_000,
      updatedAt: "2026-10-12T00:00:00.000Z",
    });
    expect(pausePlaybackCommand(playing, Date.parse("2026-10-12T00:00:30.000Z"), 120_000)).toEqual({
      status: "paused",
      seekTo: 40_000,
    });
  });

  it("does not send a seek when playback is not running or is still at zero", () => {
    expect(pausePlaybackCommand(state({ status: "paused" }), 1_000)).toEqual({
      status: "paused",
    });
    expect(
      pausePlaybackCommand(
        state({
          status: "playing",
          trackId: "sample-tone-440",
          updatedAt: "2026-10-12T00:00:00.000Z",
        }),
        Date.parse("2026-10-12T00:00:00.000Z"),
        120_000,
      ),
    ).toEqual({ status: "paused" });
  });
});

describe("drift helpers", () => {
  it("reports local position ahead of the authoritative estimate as positive", () => {
    expect(playbackDriftMs(10_000, 10_250)).toBe(250);
    expect(playbackDriftMs(10_000, 9_500)).toBe(-500);
  });

  it("only corrects beyond the hard threshold", () => {
    expect(shouldCorrectPlaybackDrift(PLAYBACK_DRIFT_CORRECTION_MS)).toBe(false);
    expect(shouldCorrectPlaybackDrift(-PLAYBACK_DRIFT_CORRECTION_MS)).toBe(false);
    expect(shouldCorrectPlaybackDrift(PLAYBACK_DRIFT_CORRECTION_MS + 1)).toBe(true);
    expect(shouldCorrectPlaybackDrift(-PLAYBACK_DRIFT_CORRECTION_MS - 1)).toBe(true);
  });

  it("labels healthy drift as in sync and larger drift as resyncing", () => {
    expect(playbackSyncLabel(null)).toBeNull();
    expect(playbackSyncLabel(999)).toBe("In sync");
    expect(playbackSyncLabel(-1_000)).toBe("In sync");
    expect(playbackSyncLabel(1_001)).toBe("Resyncing");
  });
});
