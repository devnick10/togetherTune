import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  classifyOperationalError,
  errorCodeOf,
  errorNameOf,
  logOperationalEvent,
} from "../../lib/operationalLog";
import { acquireRealtimeChannel, releaseRealtimeChannel } from "../../lib/realtimeChannel";
import { getSupabaseClient } from "../../lib/supabase";
import { getMusicProvider, resolveMusicTrack } from "../music/registry";
import type { PlaybackAdapter } from "./adapter";
import { updateRoomPlayback, getRoomPlayback } from "./api";
import { getPlaybackErrorMessage } from "./errors";
import { ProviderPlaybackAdapter } from "./router";
import {
  anticipatedState,
  buildUpdateArgs,
  estimatedPosition,
  idleState,
  normalizeServerRow,
  pausePlaybackCommand,
  playbackDriftMs,
  shouldAdoptEvent,
  shouldCommitRpcResult,
  shouldCorrectPlaybackDrift,
  PLAYBACK_DRIFT_CORRECTION_MS,
  PLAYBACK_SYNC_TOLERANCE_MS,
} from "./state";
import type { PlaybackCommand, PlaybackState, ServerPlaybackRow } from "./types";

type ChannelStatus = "SUBSCRIBED" | "CONNECTED" | "CLOSED" | "CHANNEL_ERROR" | "TIMED_OUT";

export interface PlaybackControls {
  play: () => void;
  pause: () => void;
  seekTo: (positionMs: number) => void;
  startTrack: (trackId: string) => void;
  resync: () => void;
}

export interface RoomPlaybackOptions {
  /**
   * Invoked when the current track reaches its natural end. Return true when the
   * callback handled the event (e.g. auto-advanced to the next queue entry);
   * otherwise the default pause-at-end behavior runs.
   */
  onTrackNaturalEnd?: (currentTrackId: string | null) => boolean;
}

type NaturalEndHandler = (currentTrackId: string | null) => boolean;

const neverHandledTrackEnd: NaturalEndHandler = () => false;

export function useRoomPlayback(roomId: string | undefined, options?: RoomPlaybackOptions) {
  const [state, setState] = useState<PlaybackState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [driftMs, setDriftMs] = useState<number | null>(null);
  const [realtimeStatus, setRealtimeStatus] = useState<ChannelStatus | "UNKNOWN">("UNKNOWN");

  const stateRef = useRef<PlaybackState | null>(null);
  const optimisticRef = useRef<PlaybackState | null>(null);
  const adapterRef = useRef<PlaybackAdapter | null>(null);
  const loadedTrackRef = useRef<string | null>(null);
  const lastDriftLogRef = useRef(0);
  const naturalEndRef = useRef<NaturalEndHandler>(
    options?.onTrackNaturalEnd ?? neverHandledTrackEnd,
  );

  useEffect(() => {
    naturalEndRef.current = options?.onTrackNaturalEnd ?? neverHandledTrackEnd;
  }, [options?.onTrackNaturalEnd]);

  const setStateAndRef = useCallback((next: PlaybackState) => {
    stateRef.current = next;
    setState(next);
  }, []);

  const syncAdapter = useCallback((next: PlaybackState) => {
    const adapter = adapterRef.current;
    if (!adapter) {
      return;
    }
    const track = resolveMusicTrack(next.trackId);
    if (!track || next.status === "idle") {
      if (adapter.isPlaying()) {
        adapter.pause();
      }
      return;
    }
    try {
      if (loadedTrackRef.current !== track.catalogKey) {
        loadedTrackRef.current = null;
        adapter.loadTrack(track);
        loadedTrackRef.current = track.catalogKey;
      }
    } catch (err) {
      loadedTrackRef.current = null;
      if (adapter.isPlaying()) {
        adapter.pause();
      }
      setError(getPlaybackErrorMessage(err));
      return;
    }

    const targetPositionMs = estimatedPosition(next, Date.now(), track.durationMs);
    if (targetPositionMs > 0) {
      adapter.seek(targetPositionMs);
    }
    if (next.status === "playing") {
      adapter.play();
    } else {
      adapter.pause();
    }
  }, []);

  const resyncFromServer = useCallback(async () => {
    if (!roomId) {
      return;
    }
    try {
      const row = await getRoomPlayback(roomId);
      const next = normalizeServerRow(row);
      const current = stateRef.current;
      if (!current || next.revision >= current.revision) {
        setStateAndRef(next);
        optimisticRef.current = null;
        setError(null);
        syncAdapter(next);
      }
    } catch (err) {
      logOperationalEvent("playback.resync_failed", {
        channel: "playback",
        reason: classifyOperationalError(err),
        errorName: errorNameOf(err),
        errorCode: errorCodeOf(err),
      });
      setError(getPlaybackErrorMessage(err));
    }
  }, [roomId, setStateAndRef, syncAdapter]);

  useEffect(() => {
    if (!roomId) {
      return;
    }
    const handleOnline = () => {
      void resyncFromServer();
    };
    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        void resyncFromServer();
      }
    };
    window.addEventListener("online", handleOnline);
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      window.removeEventListener("online", handleOnline);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [resyncFromServer, roomId]);

  const sendCommand = useCallback(
    (command: PlaybackCommand) => {
      const current = stateRef.current;
      if (!current) {
        return;
      }
      let args;
      try {
        args = buildUpdateArgs(current, command, resolveMusicTrack);
      } catch (err) {
        logOperationalEvent("playback.command_failed", {
          channel: "playback",
          operation: command.status,
          reason: classifyOperationalError(err),
          errorName: errorNameOf(err),
          errorCode: errorCodeOf(err),
        });
        setError(getPlaybackErrorMessage(err));
        return;
      }

      const anticipated = anticipatedState(current, args);
      optimisticRef.current = anticipated;
      setStateAndRef(anticipated);
      setError(null);
      syncAdapter(anticipated);

      void updateRoomPlayback(args)
        .then((committedRow) => {
          const committed = normalizeServerRow(committedRow);
          if (optimisticRef.current === anticipated) {
            optimisticRef.current = null;
          }
          if (shouldCommitRpcResult(stateRef.current, committed)) {
            setStateAndRef(committed);
            setError(null);
          }
        })
        .catch((err) => {
          if (optimisticRef.current === anticipated) {
            optimisticRef.current = null;
          }
          logOperationalEvent("playback.command_failed", {
            channel: "playback",
            operation: command.status,
            reason: classifyOperationalError(err),
            errorName: errorNameOf(err),
            errorCode: errorCodeOf(err),
          });
          void resyncFromServer();
          setError(getPlaybackErrorMessage(err));
        });
    },
    [resyncFromServer, setStateAndRef, syncAdapter],
  );

  useEffect(() => {
    if (!roomId) {
      return;
    }
    const client = getSupabaseClient();
    if (!client) {
      setError("Supabase is not configured.");
      return;
    }

    const adapter = new ProviderPlaybackAdapter(
      (providerId) => getMusicProvider(providerId)?.createPlaybackAdapter() ?? null,
    );
    adapter.setOnEnded(() => {
      const currentTrackId = stateRef.current?.trackId ?? null;
      const track = resolveMusicTrack(currentTrackId);
      if (naturalEndRef.current(currentTrackId)) {
        return;
      }
      if (track) {
        sendCommand({ status: "paused", seekTo: track.durationMs });
      }
    });
    adapter.setOnError((err) => {
      logOperationalEvent("playback.provider_error", {
        channel: "playback",
        provider: resolveMusicTrack(stateRef.current?.trackId ?? null)?.provider,
        reason: classifyOperationalError(err),
        errorName: errorNameOf(err),
        errorCode: errorCodeOf(err),
      });
      setError(getPlaybackErrorMessage(err));
    });
    adapterRef.current = adapter;

    void resyncFromServer();

    const synced = () => {
      void resyncFromServer();
    };

    const getRow = (
      /* eslint-disable-next-line @typescript-eslint/no-explicit-any */
      payload: any,
    ): { row: ServerPlaybackRow; deleted: boolean } => {
      if (payload.eventType === "DELETE") {
        return { row: payload.old as ServerPlaybackRow, deleted: true };
      }
      return { row: (payload.new ?? payload.old) as ServerPlaybackRow, deleted: false };
    };

    let active = true;
    let channel: Awaited<ReturnType<typeof acquireRealtimeChannel>> = null;

    void acquireRealtimeChannel(
      client,
      `playback:${roomId}`,
      { config: { private: true } },
      () => active,
    ).then((acquired) => {
      if (!acquired) {
        return;
      }
      channel = acquired;

      acquired
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "room_playback",
            filter: `room_id=eq.${roomId}`,
          },
          (payload) => {
            const { row, deleted } = getRow(payload);
            const current = stateRef.current;
            if (deleted) {
              if (current && current.revision > 0) {
                const idle = idleState(roomId);
                setStateAndRef(idle);
                optimisticRef.current = null;
                setError(null);
                syncAdapter(idle);
              }
              return;
            }
            const next = normalizeServerRow(row);
            const decision = shouldAdoptEvent(current, optimisticRef.current, next);
            if (!decision.adopt) {
              return;
            }
            if (decision.isOwnEcho) {
              optimisticRef.current = null;
            } else {
              optimisticRef.current = null;
              syncAdapter(next);
            }
            setStateAndRef(next);
            setError(null);
          },
        )
        .subscribe((status) => {
          if (status === "SUBSCRIBED") {
            synced();
          } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
            logOperationalEvent("playback.channel_error", {
              channel: "playback",
              status,
            });
          }
          setRealtimeStatus(status);
        });
    });

    return () => {
      active = false;
      adapter.destroy();
      adapterRef.current = null;
      loadedTrackRef.current = null;
      lastDriftLogRef.current = 0;
      setDriftMs(null);
      if (channel) {
        releaseRealtimeChannel(client, channel);
      }
    };
  }, [resyncFromServer, roomId, sendCommand, setStateAndRef, syncAdapter]);

  useEffect(() => {
    if (state?.status !== "playing") {
      setDriftMs(null);
      return;
    }
    const timer = window.setInterval(() => {
      const current = stateRef.current;
      const adapter = adapterRef.current;
      if (!current || current.status !== "playing" || current.optimistic || !adapter) {
        return;
      }
      if (!adapter.isPlaying()) {
        setDriftMs(null);
        return;
      }
      const track = resolveMusicTrack(current.trackId);
      const expected = estimatedPosition(current, Date.now(), track?.durationMs);
      const drift = playbackDriftMs(expected, adapter.getPositionMs());
      setDriftMs(drift);
      if (shouldCorrectPlaybackDrift(drift)) {
        adapter.seek(expected);
        const now = Date.now();
        if (now - lastDriftLogRef.current >= 10_000) {
          lastDriftLogRef.current = now;
          logOperationalEvent("playback.drift_corrected", {
            channel: "playback",
            provider: track?.provider,
            driftMs: Math.round(drift),
            thresholdMs: PLAYBACK_DRIFT_CORRECTION_MS,
            revision: current.revision,
          });
        }
      }
    }, 1_000);
    return () => window.clearInterval(timer);
  }, [state?.optimistic, state?.status, state?.trackId]);

  const controls = useMemo<PlaybackControls>(
    () => ({
      play: () => {
        if (stateRef.current?.status !== "playing") {
          sendCommand({ status: "playing" });
        }
      },
      pause: () => {
        const current = stateRef.current;
        if (current?.status === "playing") {
          const track = resolveMusicTrack(current.trackId);
          sendCommand(pausePlaybackCommand(current, Date.now(), track?.durationMs));
        }
      },
      seekTo: (positionMs) =>
        sendCommand({
          status: stateRef.current?.status === "playing" ? "playing" : "paused",
          seekTo: positionMs,
        }),
      startTrack: (trackId) => sendCommand({ status: "playing", track: trackId }),
      resync: () => void resyncFromServer(),
    }),
    [resyncFromServer, sendCommand],
  );

  return {
    state,
    error,
    isLive: realtimeStatus === "SUBSCRIBED",
    controls,
    sync: {
      driftMs,
      toleranceMs: PLAYBACK_SYNC_TOLERANCE_MS,
      correctionThresholdMs: PLAYBACK_DRIFT_CORRECTION_MS,
    },
  };
}
