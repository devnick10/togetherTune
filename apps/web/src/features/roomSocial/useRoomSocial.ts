import { ROOM_FEED_PAGE_SIZE } from "@togethertune/shared";
import type { SongReaction } from "@togethertune/shared";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  classifyOperationalError,
  errorCodeOf,
  errorNameOf,
  logOperationalEvent,
} from "../../lib/operationalLog";
import { acquireRealtimeChannel, releaseRealtimeChannel } from "../../lib/realtimeChannel";
import { getSupabaseClient } from "../../lib/supabase";
import {
  listRoomFeed,
  listRoomReactableTracks,
  listRoomSongReactions,
  sendRoomMessage,
  toggleRoomSongReaction,
} from "./api";
import { getRoomSocialErrorMessage } from "./errors";
import { mergeRoomFeed } from "./state";
import type { RoomFeedItem, RoomReactableTrack, RoomSongReactionSummary } from "./types";

type ChannelStatus = "SUBSCRIBED" | "CONNECTED" | "CLOSED" | "CHANNEL_ERROR" | "TIMED_OUT";

export interface RoomSocialControls {
  send: (body: string) => Promise<boolean>;
  toggleReaction: (trackId: string, reaction: SongReaction) => Promise<boolean>;
  loadOlder: () => void;
  resync: () => void;
}

export function useRoomSocial(roomId: string | undefined) {
  const [feed, setFeed] = useState<RoomFeedItem[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [isPending, setIsPending] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tracks, setTracks] = useState<RoomReactableTrack[]>([]);
  const [reactions, setReactions] = useState<RoomSongReactionSummary[]>([]);
  const [reactionError, setReactionError] = useState<string | null>(null);
  const [realtimeStatus, setRealtimeStatus] = useState<ChannelStatus | "UNKNOWN">("UNKNOWN");

  const roomIdRef = useRef(roomId);
  const feedRef = useRef<RoomFeedItem[]>([]);
  const hasMoreRef = useRef(false);
  const loadingMoreRef = useRef(false);

  useEffect(() => {
    roomIdRef.current = roomId;
  }, [roomId]);

  const setFeedAndRef = useCallback((next: RoomFeedItem[]) => {
    feedRef.current = next;
    setFeed(next);
  }, []);

  const setHasMoreAndRef = useCallback((next: boolean) => {
    hasMoreRef.current = next;
    setHasMore(next);
  }, []);

  const refreshLatest = useCallback(
    async (merge: boolean) => {
      if (!roomId) {
        return;
      }
      try {
        const page = await listRoomFeed(roomId);
        if (roomIdRef.current !== roomId) {
          return;
        }
        if (merge) {
          setFeedAndRef(mergeRoomFeed(feedRef.current, page));
        } else {
          setFeedAndRef(page);
          setHasMoreAndRef(page.length >= ROOM_FEED_PAGE_SIZE);
        }
        setError(null);
      } catch (err) {
        logOperationalEvent("chat.feed_sync_failed", {
          channel: "chat",
          operation: merge ? "merge_latest" : "refresh_latest",
          reason: classifyOperationalError(err),
          errorName: errorNameOf(err),
          errorCode: errorCodeOf(err),
        });
        if (roomIdRef.current === roomId) {
          setError(getRoomSocialErrorMessage(err));
        }
      } finally {
        if (roomIdRef.current === roomId) {
          setIsPending(false);
        }
      }
    },
    [roomId, setFeedAndRef, setHasMoreAndRef],
  );

  const loadOlder = useCallback(async () => {
    if (!roomId || loadingMoreRef.current) {
      return;
    }
    const oldest = feedRef.current.at(-1);
    if (!oldest) {
      setHasMoreAndRef(false);
      return;
    }

    loadingMoreRef.current = true;
    setIsLoadingMore(true);
    try {
      const page = await listRoomFeed(roomId, {
        createdAt: oldest.createdAt,
        id: oldest.id,
      });
      if (roomIdRef.current !== roomId) {
        return;
      }
      setFeedAndRef(mergeRoomFeed(feedRef.current, page));
      setHasMoreAndRef(page.length >= ROOM_FEED_PAGE_SIZE);
      setError(null);
    } catch (err) {
      logOperationalEvent("chat.feed_sync_failed", {
        channel: "chat",
        operation: "load_older",
        reason: classifyOperationalError(err),
        errorName: errorNameOf(err),
        errorCode: errorCodeOf(err),
      });
      if (roomIdRef.current === roomId) {
        setError(getRoomSocialErrorMessage(err));
      }
    } finally {
      loadingMoreRef.current = false;
      setIsLoadingMore(false);
    }
  }, [roomId, setFeedAndRef, setHasMoreAndRef]);

  const refreshReactableTracks = useCallback(async () => {
    if (!roomId) {
      return;
    }
    try {
      const next = await listRoomReactableTracks(roomId);
      if (roomIdRef.current === roomId) {
        setTracks(next);
        setReactionError(null);
      }
    } catch (err) {
      logOperationalEvent("chat.reactions_sync_failed", {
        channel: "chat",
        operation: "reactable_tracks",
        reason: classifyOperationalError(err),
        errorName: errorNameOf(err),
        errorCode: errorCodeOf(err),
      });
      if (roomIdRef.current === roomId) {
        setReactionError(getRoomSocialErrorMessage(err));
      }
    }
  }, [roomId]);

  const refreshReactions = useCallback(async () => {
    if (!roomId) {
      return;
    }
    try {
      const next = await listRoomSongReactions(roomId);
      if (roomIdRef.current === roomId) {
        setReactions(next);
        setReactionError(null);
      }
    } catch (err) {
      logOperationalEvent("chat.reactions_sync_failed", {
        channel: "chat",
        operation: "refresh_reactions",
        reason: classifyOperationalError(err),
        errorName: errorNameOf(err),
        errorCode: errorCodeOf(err),
      });
      if (roomIdRef.current === roomId) {
        setReactionError(getRoomSocialErrorMessage(err));
      }
    }
  }, [roomId]);

  useEffect(() => {
    if (!roomId) {
      setFeedAndRef([]);
      setHasMoreAndRef(false);
      setIsPending(false);
      setTracks([]);
      setReactions([]);
      setError(null);
      setReactionError(null);
      setRealtimeStatus("UNKNOWN");
      return;
    }

    setFeedAndRef([]);
    setHasMoreAndRef(false);
    setIsPending(true);
    setIsLoadingMore(false);
    loadingMoreRef.current = false;
    setTracks([]);
    setReactions([]);
    setError(null);
    setReactionError(null);
    setRealtimeStatus("UNKNOWN");

    const client = getSupabaseClient();
    if (!client) {
      setError("Supabase is not configured.");
      setIsPending(false);
      return;
    }

    void refreshLatest(false);
    void refreshReactableTracks();
    void refreshReactions();

    let active = true;
    let channel: Awaited<ReturnType<typeof acquireRealtimeChannel>> = null;

    void acquireRealtimeChannel(
      client,
      `chat:${roomId}`,
      { config: { private: true } },
      () => active,
    ).then((acquired) => {
      if (!acquired) {
        return;
      }
      if (!active) {
        releaseRealtimeChannel(client, acquired);
        return;
      }
      channel = acquired;
      acquired
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "room_feed_items",
            filter: `room_id=eq.${roomId}`,
          },
          () => {
            void refreshLatest(true);
          },
        )
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "room_song_reactions",
            filter: `room_id=eq.${roomId}`,
          },
          () => {
            void refreshReactions();
          },
        )
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "room_playback",
            filter: `room_id=eq.${roomId}`,
          },
          () => {
            void refreshReactableTracks();
          },
        )
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "room_queue",
            filter: `room_id=eq.${roomId}`,
          },
          () => {
            void refreshReactableTracks();
          },
        )
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "room_playlist_state",
            filter: `room_id=eq.${roomId}`,
          },
          () => {
            void refreshReactableTracks();
          },
        )
        .subscribe((status) => {
          if (status === "SUBSCRIBED") {
            void refreshLatest(true);
            void refreshReactableTracks();
            void refreshReactions();
          } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
            logOperationalEvent("chat.channel_error", {
              channel: "chat",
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
  }, [
    refreshLatest,
    refreshReactableTracks,
    refreshReactions,
    roomId,
    setFeedAndRef,
    setHasMoreAndRef,
  ]);

  const send = useCallback(
    async (body: string) => {
      if (!roomId) {
        return false;
      }
      try {
        await sendRoomMessage(roomId, body);
        if (roomIdRef.current !== roomId) {
          return false;
        }
        await refreshLatest(true);
        return true;
      } catch (err) {
        logOperationalEvent("chat.send_failed", {
          channel: "chat",
          operation: "send",
          reason: classifyOperationalError(err),
          errorName: errorNameOf(err),
          errorCode: errorCodeOf(err),
        });
        if (roomIdRef.current === roomId) {
          setError(getRoomSocialErrorMessage(err));
        }
        return false;
      }
    },
    [refreshLatest, roomId],
  );

  const toggleReaction = useCallback(
    async (trackId: string, reaction: SongReaction) => {
      if (!roomId) {
        return false;
      }
      try {
        await toggleRoomSongReaction(roomId, trackId, reaction);
        if (roomIdRef.current !== roomId) {
          return false;
        }
        await refreshReactions();
        return true;
      } catch (err) {
        logOperationalEvent("chat.reaction_failed", {
          channel: "chat",
          operation: "toggle_reaction",
          reason: classifyOperationalError(err),
          errorName: errorNameOf(err),
          errorCode: errorCodeOf(err),
        });
        if (roomIdRef.current === roomId) {
          setReactionError(getRoomSocialErrorMessage(err));
        }
        return false;
      }
    },
    [refreshReactions, roomId],
  );

  const controls = useMemo<RoomSocialControls>(
    () => ({
      send,
      toggleReaction,
      loadOlder: () => void loadOlder(),
      resync: () => {
        void refreshLatest(false);
        void refreshReactableTracks();
        void refreshReactions();
      },
    }),
    [loadOlder, refreshLatest, refreshReactableTracks, refreshReactions, send, toggleReaction],
  );

  return {
    feed,
    tracks,
    reactions,
    hasMore,
    isPending,
    isLoadingMore,
    error,
    reactionError,
    isLive: realtimeStatus === "SUBSCRIBED",
    controls,
  };
}
