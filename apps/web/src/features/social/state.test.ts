import { describe, expect, it } from "vitest";

import {
  formatRelativeTime,
  notificationDescription,
  notificationTitle,
  parseFriendships,
  parseNotification,
  parseNotifications,
  parseRecentListening,
} from "./state";

const validFriendship = {
  id: "11111111-1111-1111-1111-111111111111",
  status: "pending",
  requester_id: "22222222-2222-2222-2222-222222222222",
  addressee_id: "33333333-3333-3333-3333-333333333333",
  other_user_id: "33333333-3333-3333-3333-333333333333",
  other_username: "erin",
  other_display_name: "Erin",
  incoming: true,
  created_at: "2026-10-11T12:00:00.000Z",
  updated_at: "2026-10-11T12:00:00.000Z",
};

const validNotification = {
  id: "44444444-4444-4444-4444-444444444444",
  type: "friend_request",
  actor_id: "22222222-2222-2222-2222-222222222222",
  actor_username: "erin",
  actor_display_name: "Erin",
  payload: { friendship_id: "11111111-1111-1111-1111-111111111111" },
  read_at: null,
  created_at: "2026-10-11T12:00:00.000Z",
};

const validHistory = {
  id: "55555555-5555-5555-5555-555555555555",
  room_id: "66666666-6666-6666-6666-666666666666",
  track_id: "sample-tone-440",
  track_title: "Middle tone (440 Hz)",
  duration_ms: 120000,
  started_at: "2026-10-11T12:00:00.000Z",
  ended_at: null,
};

describe("parseFriendships", () => {
  it("parses rows and keeps direction", () => {
    const parsed = parseFriendships([validFriendship]);
    expect(parsed).toHaveLength(1);
    expect(parsed[0]?.status).toBe("pending");
    expect(parsed[0]?.otherUsername).toBe("erin");
    expect(parsed[0]?.incoming).toBe(true);
    expect(parsed[0]?.updatedAt).toBe("2026-10-11T12:00:00.000Z");
  });

  it("rejects unknown statuses, bad flags, and non-array payloads", () => {
    expect(() => parseFriendships([{ ...validFriendship, status: "blocked" }])).toThrow();
    expect(() => parseFriendships([{ ...validFriendship, incoming: "yes" }])).toThrow();
    expect(() => parseFriendships({})).toThrow();
  });
});

describe("parseRecentListening", () => {
  it("parses sessions and preserves open sessions", () => {
    const parsed = parseRecentListening([validHistory]);
    expect(parsed).toHaveLength(1);
    expect(parsed[0]?.endedAt).toBeNull();
    expect(parsed[0]?.trackTitle).toBe("Middle tone (440 Hz)");
  });

  it("rejects malformed history entries", () => {
    expect(() => parseRecentListening([{ ...validHistory, duration_ms: "120000" }])).toThrow();
    expect(() => parseRecentListening([{ ...validHistory, started_at: "not-a-date" }])).toThrow();
  });
});

describe("notifications", () => {
  it("parses a notification and preserves null read state", () => {
    const parsed = parseNotification(validNotification);
    expect(parsed.type).toBe("friend_request");
    expect(parsed.readAt).toBeNull();
    expect(parsed.actorDisplayName).toBe("Erin");
    expect(parseNotifications([validNotification])).toHaveLength(1);
  });

  it("rejects unknown notification types", () => {
    expect(() => parseNotification({ ...validNotification, type: "room_invite" })).toThrow();
    expect(() => parseNotifications("nope")).toThrow();
  });

  it("renders titles and descriptions for each type", () => {
    expect(notificationTitle("friend_request")).toBe("Friend request");
    expect(notificationTitle("friend_accepted")).toBe("Friends now");
    expect(notificationTitle("friend_rejected")).toBe("Request declined");

    expect(notificationDescription(parseNotification(validNotification))).toBe(
      "Erin sent you a friend request.",
    );
    expect(
      notificationDescription(parseNotification({ ...validNotification, type: "friend_accepted" })),
    ).toBe("Erin accepted your friend request.");
    expect(
      notificationDescription(parseNotification({ ...validNotification, type: "friend_rejected" })),
    ).toBe("Erin declined your friend request.");
  });
});

describe("formatRelativeTime", () => {
  const now = Date.parse("2026-10-11T12:00:00.000Z");

  it("formats recent timestamps compactly", () => {
    expect(formatRelativeTime("2026-10-11T11:59:40.000Z", now)).toBe("just now");
    expect(formatRelativeTime("2026-10-11T11:45:00.000Z", now)).toBe("15m");
    expect(formatRelativeTime("2026-10-11T09:00:00.000Z", now)).toBe("3h");
    expect(formatRelativeTime("2026-10-08T12:00:00.000Z", now)).toBe("3d");
  });

  it("falls back to a date for old timestamps", () => {
    expect(formatRelativeTime("2026-01-02T12:00:00.000Z", now)).toBe("2026-01-02");
  });
});
