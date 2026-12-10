import { sortPlaylistTracks } from "@togethertune/shared";
import type { MusicTrack, PlaylistSnapshot, PlaylistTrack } from "@togethertune/shared";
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
  addPlaylistTrack,
  createPlaylist,
  deletePlaylist,
  getRoomPlaylists,
  removePlaylistTrack,
  renamePlaylist,
  reorderPlaylistTracks,
} from "./api";
import { getPlaylistErrorMessage } from "./errors";

type ChannelStatus = "SUBSCRIBED" | "CONNECTED" | "CLOSED" | "CHANNEL_ERROR" | "TIMED_OUT";

export interface PlaylistControls {
  create: (name: string) => Promise<PlaylistSnapshot | null>;
  rename: (playlistId: string, name: string) => Promise<PlaylistSnapshot | null>;
  deletePlaylist: (playlistId: string) => Promise<PlaylistSnapshot | null>;
  addTrack: (playlistId: string, track: MusicTrack) => Promise<PlaylistSnapshot | null>;
  removeTrack: (playlistId: string, trackId: string) => Promise<PlaylistSnapshot | null>;
  reorder: (playlistId: string, orderedTrackIds: string[]) => Promise<PlaylistSnapshot | null>;
  resync: () => void;
}

const EMPTY_SNAPSHOT: PlaylistSnapshot = { revision: 0, playlists: [] };

function optimisticId(): string {
  return `optimistic-${crypto.randomUUID()}`;
}

export function useRoomPlaylists(roomId: string | undefined) {
  const [state, setState] = useState<PlaylistSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [realtimeStatus, setRealtimeStatus] = useState<ChannelStatus | "UNKNOWN">("UNKNOWN");

  const stateRef = useRef<PlaylistSnapshot | null>(null);

  const setStateAndRef = useCallback((next: PlaylistSnapshot) => {
    stateRef.current = next;
    setState(next);
  }, []);

  const refreshPlaylists = useCallback(async () => {
    if (!roomId) {
      return;
    }
    try {
      const next = await getRoomPlaylists(roomId);
      const current = stateRef.current;
      if (!current || next.revision >= current.revision) {
        setStateAndRef(next);
        setError(null);
      }
    } catch (err) {
      logOperationalEvent("playlist.resync_failed", {
        channel: "playlist",
        reason: classifyOperationalError(err),
        errorName: errorNameOf(err),
        errorCode: errorCodeOf(err),
      });
      setError(getPlaylistErrorMessage(err));
    }
  }, [roomId, setStateAndRef]);

  const sendMutation = useCallback(
    (
      operation: string,
      run: (revision: number) => Promise<PlaylistSnapshot>,
      optimistic?: (snapshot: PlaylistSnapshot) => PlaylistSnapshot | null,
    ): Promise<PlaylistSnapshot | null> => {
      const current = stateRef.current;
      if (!current) {
        return Promise.resolve(null);
      }
      if (optimistic) {
        const next = optimistic(current);
        if (next) {
          setStateAndRef(next);
          setError(null);
        }
      }
      return run(current.revision)
        .then((snapshot) => {
          setStateAndRef(snapshot);
          setError(null);
          return snapshot;
        })
        .catch(async (err) => {
          logOperationalEvent("playlist.mutation_failed", {
            channel: "playlist",
            operation,
            reason: classifyOperationalError(err),
            errorName: errorNameOf(err),
            errorCode: errorCodeOf(err),
          });
          await refreshPlaylists();
          setError(getPlaylistErrorMessage(err));
          return null;
        });
    },
    [refreshPlaylists, setStateAndRef],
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

    void refreshPlaylists();

    let active = true;
    let channel: Awaited<ReturnType<typeof acquireRealtimeChannel>> = null;

    void acquireRealtimeChannel(
      client,
      `playlists:${roomId}`,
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
            table: "room_playlist_state",
            filter: `room_id=eq.${roomId}`,
          },
          (payload) => {
            if (payload.eventType === "DELETE") {
              setStateAndRef(EMPTY_SNAPSHOT);
              setError(null);
              return;
            }
            void refreshPlaylists();
          },
        )
        .subscribe((status) => {
          if (status === "SUBSCRIBED") {
            void refreshPlaylists();
          } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
            logOperationalEvent("playlist.channel_error", {
              channel: "playlist",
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
  }, [refreshPlaylists, roomId, setStateAndRef]);

  const controls = useMemo<PlaylistControls>(
    () => ({
      create: (name) => {
        const trimmed = name.trim();
        const now = new Date().toISOString();
        const tempId = optimisticId();
        return sendMutation(
          "create",
          (revision) => createPlaylist(roomId ?? "", revision, trimmed),
          (current) => ({
            ...current,
            playlists: [
              ...current.playlists,
              {
                id: tempId,
                name: trimmed,
                createdBy: null,
                createdByName: null,
                createdAt: now,
                updatedAt: now,
                tracks: [],
              },
            ],
          }),
        );
      },
      rename: (playlistId, name) => {
        const trimmed = name.trim();
        const now = new Date().toISOString();
        return sendMutation(
          "rename",
          (revision) => renamePlaylist(roomId ?? "", revision, playlistId, trimmed),
          (current) => ({
            ...current,
            playlists: current.playlists.map((playlist) =>
              playlist.id === playlistId
                ? { ...playlist, name: trimmed, updatedAt: now }
                : playlist,
            ),
          }),
        );
      },
      deletePlaylist: (playlistId) =>
        sendMutation(
          "delete",
          (revision) => deletePlaylist(roomId ?? "", revision, playlistId),
          (current) => ({
            ...current,
            playlists: current.playlists.filter((playlist) => playlist.id !== playlistId),
          }),
        ),
      addTrack: (playlistId, track) => {
        const now = new Date().toISOString();
        const tempId = optimisticId();
        return sendMutation(
          "add_track",
          (revision) =>
            addPlaylistTrack(roomId ?? "", revision, playlistId, track.provider, track.catalogKey),
          (current) => ({
            ...current,
            playlists: current.playlists.map((playlist) => {
              if (playlist.id !== playlistId) {
                return playlist;
              }
              const ordered = sortPlaylistTracks(playlist.tracks);
              const optimisticTrack: PlaylistTrack = {
                id: tempId,
                position: ordered.length + 1,
                provider: track.provider,
                catalogKey: track.catalogKey,
                title: track.title,
                artist: track.artist,
                durationMs: track.durationMs,
                artworkUrl: track.artworkUrl,
                addedBy: null,
                addedByName: null,
                createdAt: now,
              };
              return {
                ...playlist,
                updatedAt: now,
                tracks: [...ordered, optimisticTrack],
              };
            }),
          }),
        );
      },
      removeTrack: (playlistId, trackId) => {
        const now = new Date().toISOString();
        return sendMutation(
          "remove_track",
          (revision) => removePlaylistTrack(roomId ?? "", revision, playlistId, trackId),
          (current) => ({
            ...current,
            playlists: current.playlists.map((playlist) => {
              if (playlist.id !== playlistId) {
                return playlist;
              }
              return {
                ...playlist,
                updatedAt: now,
                tracks: sortPlaylistTracks(
                  playlist.tracks.filter((track) => track.id !== trackId),
                ).map((track, index) => ({ ...track, position: index + 1 })),
              };
            }),
          }),
        );
      },
      reorder: (playlistId, orderedTrackIds) => {
        const now = new Date().toISOString();
        return sendMutation(
          "reorder",
          (revision) => reorderPlaylistTracks(roomId ?? "", revision, playlistId, orderedTrackIds),
          (current) => ({
            ...current,
            playlists: current.playlists.map((playlist) => {
              if (playlist.id !== playlistId) {
                return playlist;
              }
              const byId = new Map(playlist.tracks.map((track) => [track.id, track] as const));
              const ordered = orderedTrackIds
                .map((id) => byId.get(id))
                .filter((track): track is PlaylistTrack => Boolean(track));
              if (ordered.length !== playlist.tracks.length) {
                return playlist;
              }
              return {
                ...playlist,
                updatedAt: now,
                tracks: ordered.map((track, index) => ({ ...track, position: index + 1 })),
              };
            }),
          }),
        );
      },
      resync: () => void refreshPlaylists(),
    }),
    [refreshPlaylists, roomId, sendMutation],
  );

  return {
    snapshot: state,
    isPending: state === null,
    error,
    isLive: realtimeStatus === "SUBSCRIBED",
    controls,
  };
}
