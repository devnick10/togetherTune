import type { QueueSnapshot } from "@togethertune/shared";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { getSupabaseClient } from "../../lib/supabase";
import { enqueueTrack, getRoomQueue, removeQueueEntry, reorderQueue } from "./api";
import { getQueueErrorMessage } from "./errors";

type ChannelStatus = "SUBSCRIBED" | "CONNECTED" | "CLOSED" | "CHANNEL_ERROR" | "TIMED_OUT";

export interface QueueControls {
  enqueue: (trackId: string) => void;
  remove: (entryId: string) => void;
  reorder: (orderedEntryIds: string[]) => void;
  resync: () => void;
}

const EMPTY_SNAPSHOT: QueueSnapshot = { revision: 0, entries: [] };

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
      setError(getQueueErrorMessage(err));
    }
  }, [roomId, setStateAndRef]);

  const sendMutation = useCallback(
    (run: (revision: number) => Promise<QueueSnapshot>) => {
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

    const channel = client
      .channel(`queue:${roomId}`, { config: { private: true } })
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
        }
        setRealtimeStatus(status);
      });

    return () => {
      void client.removeChannel(channel);
    };
  }, [refreshQueue, roomId, setStateAndRef]);

  const controls = useMemo<QueueControls>(
    () => ({
      enqueue: (trackId) =>
        sendMutation((revision) => enqueueTrack(roomId ?? "", revision, trackId)),
      remove: (entryId) =>
        sendMutation((revision) => removeQueueEntry(roomId ?? "", revision, entryId)),
      reorder: (orderedEntryIds) =>
        sendMutation((revision) => reorderQueue(roomId ?? "", revision, orderedEntryIds)),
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
