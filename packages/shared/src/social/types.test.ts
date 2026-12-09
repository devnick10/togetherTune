import { describe, expect, it } from "vitest";

import {
  FRIENDSHIP_STATUSES,
  MAX_HISTORY_LIMIT,
  NOTIFICATION_TYPES,
  ROOM_ACTIVITY_TYPES,
  SONG_REACTIONS,
} from "./types";

describe("social type constants", () => {
  it("lists the complete friendship state machine", () => {
    expect(FRIENDSHIP_STATUSES).toEqual(["pending", "accepted", "rejected", "cancelled"]);
  });

  it("lists the supported notification types", () => {
    expect(NOTIFICATION_TYPES).toEqual(["friend_request", "friend_accepted", "friend_rejected"]);
  });

  it("caps recent-history pagination", () => {
    expect(MAX_HISTORY_LIMIT).toBe(100);
  });

  it("lists the supported song reactions and room activity types", () => {
    expect(SONG_REACTIONS).toEqual(["like", "dislike", "replay"]);
    expect(ROOM_ACTIVITY_TYPES).toEqual([
      "queue_updated",
      "playback_started",
      "playback_paused",
      "playback_resumed",
      "playback_stopped",
    ]);
  });
});
