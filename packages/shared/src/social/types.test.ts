import { describe, expect, it } from "vitest";

import { FRIENDSHIP_STATUSES, MAX_HISTORY_LIMIT, NOTIFICATION_TYPES } from "./types";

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
});
