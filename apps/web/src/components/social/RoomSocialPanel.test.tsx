// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  useRoomSocial: vi.fn(),
  send: vi.fn(),
  toggleReaction: vi.fn(),
  loadOlder: vi.fn(),
  resync: vi.fn(),
}));

vi.mock("../../features/roomSocial/useRoomSocial", () => ({
  useRoomSocial: mocks.useRoomSocial,
}));

import { RoomSocialPanel } from "./RoomSocialPanel";

const currentUserId = "00000000-0000-0000-0000-000000000001";
const otherUserId = "00000000-0000-0000-0000-000000000002";

const feed = [
  {
    id: "33333333-3333-3333-3333-333333333333",
    kind: "message" as const,
    actorId: currentUserId,
    actorUsername: "alice",
    actorDisplayName: "Alice",
    body: "Hi Bob",
    activityType: null,
    trackId: null,
    trackTitle: null,
    createdAt: "2026-12-08T10:02:00.000Z",
  },
  {
    id: "22222222-2222-2222-2222-222222222222",
    kind: "activity" as const,
    actorId: currentUserId,
    actorUsername: "alice",
    actorDisplayName: "Alice",
    body: null,
    activityType: "playback_started" as const,
    trackId: "sample-tone-440",
    trackTitle: "Middle tone (440 Hz)",
    createdAt: "2026-12-08T10:01:00.000Z",
  },
  {
    id: "11111111-1111-1111-1111-111111111111",
    kind: "message" as const,
    actorId: otherUserId,
    actorUsername: "bob",
    actorDisplayName: "Bob",
    body: "Hello Alice",
    activityType: null,
    trackId: null,
    trackTitle: null,
    createdAt: "2026-12-08T10:00:00.000Z",
  },
];

const tracks = [
  {
    trackId: "sample-tone-440",
    title: "Middle tone (440 Hz)",
    artist: null,
    sources: ["Now playing", "Queue"],
  },
];

const reactions = [
  {
    trackId: "sample-tone-440",
    reaction: "like" as const,
    count: 1,
    reacted: false,
  },
];

function mockHook(overrides: Record<string, unknown> = {}) {
  mocks.useRoomSocial.mockReturnValue({
    feed,
    tracks,
    reactions,
    hasMore: false,
    isPending: false,
    isLoadingMore: false,
    error: null,
    reactionError: null,
    isLive: true,
    controls: {
      send: mocks.send,
      toggleReaction: mocks.toggleReaction,
      loadOlder: mocks.loadOlder,
      resync: mocks.resync,
    },
    ...overrides,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.send.mockResolvedValue(true);
  mocks.toggleReaction.mockResolvedValue(true);
  mockHook();
});

describe("RoomSocialPanel", () => {
  it("renders messages and activity in chronological order", () => {
    render(<RoomSocialPanel roomId="room-1" currentUserId={currentUserId} />);

    expect(screen.getByText("Hello Alice")).toBeInTheDocument();
    expect(screen.getByText("Alice started playing Middle tone (440 Hz).")).toBeInTheDocument();
    expect(screen.getByText("Hi Bob")).toBeInTheDocument();
    expect(screen.getByText("You")).toBeInTheDocument();

    const items = screen
      .getByRole("list", { name: "Room chat and activity" })
      .querySelectorAll("li");
    expect(items[0]).toHaveTextContent("Hello Alice");
    expect(items[1]).toHaveTextContent("Alice started playing");
    expect(items[2]).toHaveTextContent("Hi Bob");
  });

  it("sends a trimmed message and ignores an empty one", async () => {
    render(<RoomSocialPanel roomId="room-1" currentUserId={currentUserId} />);

    expect(screen.getByRole("button", { name: "Send" })).toBeDisabled();

    fireEvent.change(screen.getByLabelText("Message"), {
      target: { value: "  Ready when you are  " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));

    await waitFor(() => expect(mocks.send).toHaveBeenCalledWith("Ready when you are"));
    await waitFor(() => expect(screen.getByLabelText("Message")).toHaveValue(""));
  });

  it("toggles a reaction for the selected track", async () => {
    render(<RoomSocialPanel roomId="room-1" currentUserId={currentUserId} />);

    fireEvent.click(screen.getByRole("button", { name: "Like Middle tone (440 Hz)" }));

    await waitFor(() =>
      expect(mocks.toggleReaction).toHaveBeenCalledWith("sample-tone-440", "like"),
    );
    expect(screen.getByRole("button", { name: "Like Middle tone (440 Hz)" })).toHaveTextContent(
      "1",
    );
  });

  it("loads older items and retries feed errors", () => {
    mockHook({ hasMore: true, error: "Network error. Try again." });
    render(<RoomSocialPanel roomId="room-1" currentUserId={currentUserId} />);

    fireEvent.click(screen.getByRole("button", { name: "Load older" }));
    fireEvent.click(screen.getByRole("button", { name: "Retry sync" }));

    expect(mocks.loadOlder).toHaveBeenCalled();
    expect(mocks.resync).toHaveBeenCalled();
  });
});
