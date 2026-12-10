import type { QueueSnapshot } from "@togethertune/shared";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  classifyOperationalError,
  errorCodeOf,
  errorNameOf,
  logOperationalEvent,
} from "../../lib/operationalLog";
import { getSupabaseClient } from "../../lib/supabase";
import { acquireRealtimeChannel, releaseRealtimeChannel } from "../../lib/realtimeChannel";
import {
  enqueueTrack,
  enqueueTrackNext,
  getRoomQueue,
  removeQueueEntry,
  reorderQueue,
} from "./api";
import { getQueueErrorMessage } from "./errors";

type ChannelStatus = "SUBSCRIBED" | "CONNECTED" | "CLOSED" | "CHANNEL_ERROR" | "TIMED_OUT";

export interface QueueControls {
  enqueue: (trackId: string) => void;
  enqueueNext: (trackId: string) => void;
  remove: (entryId: string) => void;
  reorder: (orderedEntryIds: string[]) => void;
  resync: () => void;
}

const EMPTY_SNAPSHOT: QueueSnapshot = {
  revision: 0,
  entries: [],
  updatedByName: null,
  updatedAt: null,
};

export function useRoomQueue(roomId: string | undefined) {
  const [state, setState] = useState<QueueSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [realtimeStatus, setRealtimeStatus] = useState<ChannelStatus | "UNKNOWN">("UNKNOWN");

  const stateRef = useRef<QueueSnapshot | null>(null);

  const setStateAndRef = useCallback((next: QueueSnapshot) => {
    stateRef.current = next;
    setState(next);
  }, []);

  const refreshQueue = useCallback(async () => {
    if (!roomId) {
      return;
    }
    try {
      const next = await getRoomQueue(roomId);
      const current = stateRef.current;
      if (!current || next.revision >= current.revision) {
        setStateAndRef(next);
        setError(null);
      }
    } catch (err) {
      logOperationalEvent("queue.resync_failed", {
        channel: "queue",
        reason: classifyOperationalError(err),
        errorName: errorNameOf(err),
        errorCode: errorCodeOf(err),
      });
      setError(getQueueErrorMessage(err));
    }
  }, [roomId, setStateAndRef]);

  const sendMutation = useCallback(
    (operation: string, run: (revision: number) => Promise<QueueSnapshot>) => {
      const current = stateRef.current;
      if (!current) {
        return;
      }
      void run(current.revision)
        .then((snapshot) => {
          setStateAndRef(snapshot);
          setError(null);
        })
        .catch((err) => {
          logOperationalEvent("queue.mutation_failed", {
            channel: "queue",
            operation,
            reason: classifyOperationalError(err),
            errorName: errorNameOf(err),
            errorCode: errorCodeOf(err),
          });
          void refreshQueue();
          setError(getQueueErrorMessage(err));
        });
    },
    [refreshQueue, setStateAndRef],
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

    void refreshQueue();

    let active = true;
    let channel: Awaited<ReturnType<typeof acquireRealtimeChannel>> = null;

    void acquireRealtimeChannel(
      client,
      `queue:${roomId}`,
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
            table: "room_queue",
            filter: `room_id=eq.${roomId}`,
          },
          (payload) => {
            if (payload.eventType === "DELETE") {
              setStateAndRef(EMPTY_SNAPSHOT);
              setError(null);
              return;
            }
            void refreshQueue();
          },
        )
        .subscribe((status) => {
          if (status === "SUBSCRIBED") {
            void refreshQueue();
          } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
            logOperationalEvent("queue.channel_error", {
              channel: "queue",
              status,
            });
          }
          setRealtimeStatus(status);
        });
    });

    return () => {
      active = false;
      if (channel) {
        releaseRealtimeChannel(client, channel);
      }
    };
  }, [refreshQueue, roomId, setStateAndRef]);

  const controls = useMemo<QueueControls>(
    () => ({
      enqueue: (trackId) =>
        sendMutation("enqueue", (revision) => enqueueTrack(roomId ?? "", revision, trackId)),
      enqueueNext: (trackId) =>
        sendMutation("enqueue_next", (revision) =>
          enqueueTrackNext(roomId ?? "", revision, trackId),
        ),
      remove: (entryId) =>
        sendMutation("remove", (revision) => removeQueueEntry(roomId ?? "", revision, entryId)),
      reorder: (orderedEntryIds) =>
        sendMutation("reorder", (revision) =>
          reorderQueue(roomId ?? "", revision, orderedEntryIds),
        ),
      resync: () => void refreshQueue(),
    }),
    [refreshQueue, roomId, sendMutation],
  );

  return {
    snapshot: state,
    isPending: state === null,
    error,
    isLive: realtimeStatus === "SUBSCRIBED",
    controls,
  };
}
