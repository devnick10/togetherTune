// @vitest-environment jsdom
import type { PlaylistSnapshot } from "@togethertune/shared";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  useRoomPlaylists: vi.fn(),
  create: vi.fn(),
  rename: vi.fn(),
  deletePlaylist: vi.fn(),
  addTrack: vi.fn(),
  removeTrack: vi.fn(),
  reorder: vi.fn(),
  resync: vi.fn(),
}));

vi.mock("../../features/playlists/useRoomPlaylists", () => ({
  useRoomPlaylists: mocks.useRoomPlaylists,
}));

import { PlaylistPanel } from "./PlaylistPanel";

const PLAYLIST_ID = "11111111-1111-1111-1111-111111111111";
const TRACK_ID = "22222222-2222-2222-2222-222222222222";

const snapshot: PlaylistSnapshot = {
  revision: 2,
  playlists: [
    {
      id: PLAYLIST_ID,
      name: "Road trip",
      createdBy: "00000000-0000-0000-0000-000000000001",
      createdByName: "Alice",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
      tracks: [
        {
          id: TRACK_ID,
          position: 1,
          provider: "sample",
          catalogKey: "sample-tone-220",
          title: "Deep tone (220 Hz)",
          artist: null,
          durationMs: 120000,
          artworkUrl: null,
          addedBy: "00000000-0000-0000-0000-000000000001",
          addedByName: "Alice",
          createdAt: "2026-01-01T00:00:00.000Z",
        },
        {
          id: "33333333-3333-3333-3333-333333333333",
          position: 2,
          provider: "sample",
          catalogKey: "sample-tone-660",
          title: "Bright tone (660 Hz)",
          artist: null,
          durationMs: 120000,
          artworkUrl: null,
          addedBy: "00000000-0000-0000-0000-000000000002",
          addedByName: "Bob",
          createdAt: "2026-01-01T00:01:00.000Z",
        },
      ],
    },
  ],
};

function mockHook(
  overrides: {
    snapshot?: PlaylistSnapshot | null;
    error?: string | null;
    isPending?: boolean;
  } = {},
) {
  mocks.useRoomPlaylists.mockReturnValue({
    snapshot: overrides.snapshot === undefined ? snapshot : overrides.snapshot,
    isPending: overrides.isPending ?? false,
    error: overrides.error ?? null,
    isLive: true,
    controls: {
      create: mocks.create,
      rename: mocks.rename,
      deletePlaylist: mocks.deletePlaylist,
      addTrack: mocks.addTrack,
      removeTrack: mocks.removeTrack,
      reorder: mocks.reorder,
      resync: mocks.resync,
    },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.create.mockResolvedValue(snapshot);
  mocks.rename.mockResolvedValue(snapshot);
  mocks.deletePlaylist.mockResolvedValue({ revision: 3, playlists: [] });
  mocks.addTrack.mockResolvedValue(snapshot);
  mocks.removeTrack.mockResolvedValue(snapshot);
  mocks.reorder.mockResolvedValue(snapshot);
  mockHook();
});

describe("PlaylistPanel", () => {
  it("rejects a blank playlist name before calling the API", () => {
    render(<PlaylistPanel roomId="room-1" />);

    fireEvent.click(screen.getByRole("button", { name: "Create playlist" }));

    expect(screen.getByText("Playlist name is required.")).toBeInTheDocument();
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("creates a playlist with a trimmed name", async () => {
    render(<PlaylistPanel roomId="room-1" />);

    fireEvent.change(screen.getByLabelText("New playlist name"), {
      target: { value: "  Night drive  " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create playlist" }));

    await waitFor(() => expect(mocks.create).toHaveBeenCalledWith("Night drive"));
  });

  it("adds, reorders, removes, renames, and deletes a shared playlist", async () => {
    render(<PlaylistPanel roomId="room-1" />);

    fireEvent.click(screen.getByRole("button", { name: "Add Bright tone (660 Hz) to playlist" }));
    await waitFor(() =>
      expect(mocks.addTrack).toHaveBeenCalledWith(
        PLAYLIST_ID,
        expect.objectContaining({ catalogKey: "sample-tone-660", provider: "sample" }),
      ),
    );

    fireEvent.click(
      screen.getByRole("button", { name: "Move Bright tone (660 Hz) up in playlist" }),
    );
    await waitFor(() =>
      expect(mocks.reorder).toHaveBeenCalledWith(PLAYLIST_ID, [
        "33333333-3333-3333-3333-333333333333",
        TRACK_ID,
      ]),
    );

    fireEvent.click(
      screen.getByRole("button", { name: "Remove Deep tone (220 Hz) from playlist" }),
    );
    await waitFor(() => expect(mocks.removeTrack).toHaveBeenCalledWith(PLAYLIST_ID, TRACK_ID));

    fireEvent.click(screen.getByRole("button", { name: "Rename" }));
    fireEvent.change(screen.getByLabelText("Playlist name"), {
      target: { value: "Night drive" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save name" }));
    await waitFor(() => expect(mocks.rename).toHaveBeenCalledWith(PLAYLIST_ID, "Night drive"));

    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm delete" }));
    await waitFor(() => expect(mocks.deletePlaylist).toHaveBeenCalledWith(PLAYLIST_ID));
  });

  it("shows sync errors and retries", () => {
    mockHook({ error: "Network error. Check your connection and try again." });
    render(<PlaylistPanel roomId="room-1" />);

    expect(
      screen.getByText("Network error. Check your connection and try again."),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retry sync" }));
    expect(mocks.resync).toHaveBeenCalled();
  });

  it("shows a retry instead of a permanent loading state when the first load fails", () => {
    mockHook({
      snapshot: null,
      isPending: true,
      error: "Network error. Check your connection and try again.",
    });
    render(<PlaylistPanel roomId="room-1" />);

    expect(screen.queryByText("Loading playlists…")).not.toBeInTheDocument();
    expect(
      screen.getByText("Network error. Check your connection and try again."),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retry sync" }));
    expect(mocks.resync).toHaveBeenCalled();
  });
});
