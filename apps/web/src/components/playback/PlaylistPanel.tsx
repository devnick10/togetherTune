import {
  MAX_PLAYLISTS_PER_ROOM,
  MAX_PLAYLIST_TRACKS,
  movePlaylistTrack,
  playlistNameSchema,
  sortPlaylists,
  sortPlaylistTracks,
} from "@togethertune/shared";
import type { MusicTrack, Playlist } from "@togethertune/shared";
import { useEffect, useMemo, useState, type FormEvent } from "react";

import { getDefaultMusicProvider } from "../../features/music/registry";
import { useMusicTracks } from "../../features/music/useMusicTracks";
import { useRoomPlaylists } from "../../features/playlists/useRoomPlaylists";
import { AudiusSearch } from "../music/AudiusSearch";
import { TrackSourceLink } from "../music/TrackSourceLink";
import { Button } from "../ui/Button";
import { TextField } from "../ui/TextField";

const BROWSE_TRACKS = getDefaultMusicProvider().browse();

function formatDuration(ms: number | null): string {
  if (ms === null || ms <= 0) {
    return "—";
  }
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}

type PlaylistPanelProps = {
  roomId: string;
};

export function PlaylistPanel({ roomId }: PlaylistPanelProps) {
  const { snapshot, isPending, error, isLive, controls } = useRoomPlaylists(roomId);
  const [name, setName] = useState("");
  const [nameError, setNameError] = useState<string | undefined>();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameName, setRenameName] = useState("");
  const [renameError, setRenameError] = useState<string | undefined>();
  const [deleteArmedId, setDeleteArmedId] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<string | null>(null);

  const playlists = useMemo(() => (snapshot ? sortPlaylists(snapshot.playlists) : []), [snapshot]);
  const selected = playlists.find((playlist) => playlist.id === selectedId) ?? playlists[0] ?? null;
  const resolvedTracks = useMusicTracks(
    snapshot?.playlists.flatMap((playlist) => playlist.tracks.map((track) => track.catalogKey)) ??
      [],
  );

  useEffect(() => {
    setRenamingId(null);
    setRenameError(undefined);
    setDeleteArmedId(null);
  }, [selected?.id]);

  useEffect(() => {
    if (selectedId && !playlists.some((playlist) => playlist.id === selectedId)) {
      setSelectedId(null);
    }
  }, [playlists, selectedId]);

  const isBusy = pendingAction !== null;
  const atPlaylistLimit = playlists.length >= MAX_PLAYLISTS_PER_ROOM;

  if (isPending) {
    return (
      <section className="rounded-lg border border-zinc-800 bg-zinc-900/60 p-4">
        {error ? (
          <div className="flex flex-col gap-2 rounded-md border border-amber-900/60 bg-amber-950/30 p-3">
            <p className="text-sm text-amber-300">{error}</p>
            <div>
              <button
                type="button"
                onClick={controls.resync}
                className="rounded-md bg-amber-600/20 px-3 py-1.5 text-xs font-medium text-amber-200 transition-colors hover:bg-amber-600/30"
              >
                Retry sync
              </button>
            </div>
          </div>
        ) : (
          <p className="text-sm text-zinc-400">Loading playlists…</p>
        )}
      </section>
    );
  }

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = playlistNameSchema.safeParse(name);
    if (!result.success) {
      setNameError(result.error.issues[0]?.message);
      return;
    }
    setNameError(undefined);
    setPendingAction("create");
    const next = await controls.create(result.data);
    setPendingAction(null);
    if (next) {
      setName("");
      const created = next.playlists.find((playlist) => playlist.name === result.data);
      if (created) {
        setSelectedId(created.id);
      }
    }
  }

  async function handleRename(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) {
      return;
    }
    const result = playlistNameSchema.safeParse(renameName);
    if (!result.success) {
      setRenameError(result.error.issues[0]?.message);
      return;
    }
    setRenameError(undefined);
    setPendingAction(`rename:${selected.id}`);
    const next = await controls.rename(selected.id, result.data);
    setPendingAction(null);
    if (next) {
      setRenamingId(null);
    }
  }

  function beginRename(playlist: Playlist) {
    setRenamingId(playlist.id);
    setRenameName(playlist.name);
    setRenameError(undefined);
    setDeleteArmedId(null);
  }

  async function handleDelete(playlistId: string) {
    if (deleteArmedId !== playlistId) {
      setDeleteArmedId(playlistId);
      return;
    }
    setPendingAction(`delete:${playlistId}`);
    const next = await controls.deletePlaylist(playlistId);
    setPendingAction(null);
    if (next) {
      setDeleteArmedId(null);
      setSelectedId(null);
    }
  }

  async function handleAddTrack(track: MusicTrack) {
    if (!selected) {
      return;
    }
    setPendingAction(`add:${selected.id}:${track.catalogKey}`);
    await controls.addTrack(selected.id, track);
    setPendingAction(null);
  }

  async function handleRemoveTrack(trackId: string) {
    if (!selected) {
      return;
    }
    setPendingAction(`remove:${trackId}`);
    await controls.removeTrack(selected.id, trackId);
    setPendingAction(null);
  }

  async function handleMoveTrack(trackId: string, delta: -1 | 1) {
    if (!selected) {
      return;
    }
    const next = movePlaylistTrack(selected.tracks, trackId, delta);
    if (!next) {
      return;
    }
    setPendingAction(`reorder:${selected.id}`);
    await controls.reorder(
      selected.id,
      next.map((track) => track.id),
    );
    setPendingAction(null);
  }

  function selectPlaylist(playlistId: string) {
    setSelectedId(playlistId);
  }

  const selectedTracks = selected ? sortPlaylistTracks(selected.tracks) : [];
  const selectedIsFull = selectedTracks.length >= MAX_PLAYLIST_TRACKS;

  return (
    <section className="flex min-w-0 flex-col gap-4 rounded-lg border border-zinc-800 bg-zinc-900/60 p-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-zinc-100">Shared playlists</h3>
        <div className="flex items-center gap-3">
          <span className="text-[11px] tabular-nums text-zinc-600">
            {playlists.length} {playlists.length === 1 ? "playlist" : "playlists"}
          </span>
          <span
            className={`flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium ${
              isLive ? "bg-emerald-500/15 text-emerald-300" : "bg-zinc-800 text-zinc-500"
            }`}
            role="status"
            aria-label={isLive ? "Playlists live" : "Playlists reconnecting"}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${isLive ? "bg-emerald-400" : "bg-zinc-600"}`}
            />
            {isLive ? "Live" : "Sync"}
          </span>
        </div>
      </div>

      {error ? (
        <div className="flex flex-col gap-2 rounded-md border border-amber-900/60 bg-amber-950/30 p-3">
          <p className="text-sm text-amber-300">{error}</p>
          <div>
            <button
              type="button"
              onClick={controls.resync}
              className="rounded-md bg-amber-600/20 px-3 py-1.5 text-xs font-medium text-amber-200 transition-colors hover:bg-amber-600/30"
            >
              Retry sync
            </button>
          </div>
        </div>
      ) : null}

      <form
        onSubmit={handleCreate}
        noValidate
        className="flex flex-col gap-2 sm:flex-row sm:items-end"
      >
        <div className="min-w-0 flex-1">
          <TextField
            id="new-playlist-name"
            label="New playlist name"
            value={name}
            onValueChange={setName}
            error={nameError}
            placeholder="e.g. Road trip"
            autoComplete="off"
            disabled={isBusy || atPlaylistLimit}
            required
          />
        </div>
        <Button
          type="submit"
          isLoading={pendingAction === "create"}
          disabled={isBusy || atPlaylistLimit}
          className="shrink-0"
        >
          Create playlist
        </Button>
      </form>

      {atPlaylistLimit ? (
        <p className="text-[11px] text-zinc-500">
          This room has the maximum of {MAX_PLAYLISTS_PER_ROOM} playlists.
        </p>
      ) : null}

      {playlists.length === 0 ? (
        <p className="text-xs text-zinc-400">
          No shared playlists yet. Create one to collect tracks with your friend.
        </p>
      ) : (
        <div className="flex min-w-0 flex-col gap-3 lg:flex-row">
          <ul aria-label="Room playlists" className="flex shrink-0 flex-col gap-1 lg:w-52">
            {playlists.map((playlist) => (
              <li key={playlist.id}>
                <button
                  type="button"
                  onClick={() => selectPlaylist(playlist.id)}
                  aria-pressed={selected?.id === playlist.id}
                  className={`flex w-full items-center justify-between gap-2 rounded-md border px-3 py-2 text-left transition-colors ${
                    selected?.id === playlist.id
                      ? "border-violet-700 bg-violet-950/30 text-zinc-100"
                      : "border-zinc-800 bg-zinc-950/60 text-zinc-300 hover:border-zinc-700"
                  }`}
                >
                  <span className="min-w-0 truncate text-sm">{playlist.name}</span>
                  <span className="shrink-0 text-[11px] tabular-nums text-zinc-500">
                    {playlist.tracks.length}
                  </span>
                </button>
              </li>
            ))}
          </ul>

          {selected ? (
            <div className="flex min-w-0 flex-1 flex-col gap-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <h4 className="truncate text-sm font-semibold text-zinc-100">{selected.name}</h4>
                  <p className="text-[11px] text-zinc-500">
                    {selectedTracks.length} {selectedTracks.length === 1 ? "track" : "tracks"}
                    {selected.createdByName ? ` · Started by ${selected.createdByName}` : ""}
                  </p>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-1">
                  <button
                    type="button"
                    onClick={() => beginRename(selected)}
                    disabled={isBusy}
                    className="rounded-md px-2 py-1 text-xs text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-200 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Rename
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDelete(selected.id)}
                    disabled={isBusy}
                    className={`rounded-md px-2 py-1 text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                      deleteArmedId === selected.id
                        ? "bg-red-950/60 text-red-200 hover:bg-red-900/60"
                        : "text-zinc-500 hover:bg-red-950/50 hover:text-red-300"
                    }`}
                  >
                    {deleteArmedId === selected.id ? "Confirm delete" : "Delete"}
                  </button>
                </div>
              </div>

              {renamingId === selected.id ? (
                <form onSubmit={handleRename} noValidate className="flex flex-col gap-2">
                  <TextField
                    id="rename-playlist-name"
                    label="Playlist name"
                    value={renameName}
                    onValueChange={setRenameName}
                    error={renameError}
                    autoComplete="off"
                    disabled={isBusy}
                    required
                  />
                  <div className="flex items-center gap-2">
                    <Button
                      type="submit"
                      isLoading={pendingAction === `rename:${selected.id}`}
                      disabled={isBusy}
                    >
                      Save name
                    </Button>
                    <Button variant="ghost" onClick={() => setRenamingId(null)} disabled={isBusy}>
                      Cancel
                    </Button>
                  </div>
                </form>
              ) : null}

              {selectedTracks.length === 0 ? (
                <p className="text-xs text-zinc-400">This playlist is empty. Add a track below.</p>
              ) : (
                <ol aria-label="Playlist tracks" className="flex flex-col gap-1.5">
                  {selectedTracks.map((track, index) => {
                    const resolved = resolvedTracks[track.catalogKey];
                    const title = resolved?.title ?? track.title ?? "Audius track";
                    const artist = resolved?.artist ?? track.artist;
                    const durationMs = resolved?.durationMs ?? track.durationMs;
                    const upOrder = movePlaylistTrack(selectedTracks, track.id, -1);
                    const downOrder = movePlaylistTrack(selectedTracks, track.id, 1);
                    const optimistic = track.id.startsWith("optimistic-");
                    return (
                      <li
                        key={track.id}
                        className="flex min-w-0 items-center gap-2 rounded-md border border-zinc-800 bg-zinc-950/60 px-3 py-2"
                      >
                        <span className="w-5 shrink-0 text-right text-xs tabular-nums text-zinc-600">
                          {index + 1}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm text-zinc-100">{title}</p>
                          <p className="truncate text-[11px] text-zinc-500">
                            {artist ? `${artist} · ` : ""}
                            {formatDuration(durationMs)} ·{" "}
                            {optimistic
                              ? "Adding…"
                              : track.addedByName
                                ? `Added by ${track.addedByName}`
                                : "Added by a former member"}
                            <TrackSourceLink track={resolved} prefix=" · " />
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void handleMoveTrack(track.id, -1)}
                            disabled={!upOrder || isBusy}
                            aria-label={`Move ${title} up in playlist`}
                            className="flex h-6 w-6 items-center justify-center rounded-md text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-200 disabled:cursor-not-allowed disabled:opacity-30"
                          >
                            ↑
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleMoveTrack(track.id, 1)}
                            disabled={!downOrder || isBusy}
                            aria-label={`Move ${title} down in playlist`}
                            className="flex h-6 w-6 items-center justify-center rounded-md text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-200 disabled:cursor-not-allowed disabled:opacity-30"
                          >
                            ↓
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleRemoveTrack(track.id)}
                            disabled={isBusy}
                            aria-label={`Remove ${title} from playlist`}
                            className="rounded-md px-2 py-1 text-xs text-zinc-500 transition-colors hover:bg-red-950/50 hover:text-red-300 disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            Remove
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              )}

              <div className="flex flex-col gap-2 border-t border-zinc-800 pt-3">
                <p className="text-[11px] font-medium uppercase tracking-wide text-zinc-500">
                  Add to playlist
                </p>
                <AudiusSearch
                  onPick={(track) => void handleAddTrack(track)}
                  actionLabel={(track) => `Add ${track.title} to playlist`}
                  disabled={isBusy || selectedIsFull}
                />
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  {BROWSE_TRACKS.map((candidate) => (
                    <button
                      key={candidate.catalogKey}
                      type="button"
                      onClick={() => void handleAddTrack(candidate)}
                      disabled={isBusy || selectedIsFull}
                      aria-label={`Add ${candidate.title} to playlist`}
                      className="flex min-w-0 items-center justify-between gap-2 rounded-md border border-zinc-800 bg-zinc-950/60 px-3 py-2 text-left transition-colors hover:border-violet-700 hover:bg-violet-950/30 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <span className="truncate text-xs text-zinc-100">{candidate.title}</span>
                      <span className="shrink-0 text-[11px] text-violet-400">+ Add</span>
                    </button>
                  ))}
                </div>
                {selectedIsFull ? (
                  <p className="text-[11px] text-zinc-500">
                    This playlist is full ({MAX_PLAYLIST_TRACKS} tracks).
                  </p>
                ) : null}
              </div>
            </div>
          ) : null}
        </div>
      )}
    </section>
  );
}
