import { describe, expect, it } from "vitest";

import { flattenPresenceState } from "./presenceState";

describe("flattenPresenceState", () => {
  it("flattens the realtime presence state into sessions", () => {
    const state = {
      "alice:ref-1": [
        { userId: "alice", joinedAt: "2026-10-12T01:00:00.000Z", presence_ref: "ref-1" },
      ],
      "bob:ref-2": [{ userId: "bob", joinedAt: "2026-10-12T01:02:00.000Z", presence_ref: "ref-2" }],
    };

    const result = flattenPresenceState(state);
    expect(result).toHaveLength(2);
    expect(result.map((session) => session.userId)).toEqual(["alice", "bob"]);
  });

  it("keeps the newest session when a user is connected from multiple devices", () => {
    const state = {
      "alice:ref-1": [
        { userId: "alice", joinedAt: "2026-10-12T01:00:00.000Z", presence_ref: "ref-1" },
      ],
      "alice:ref-2": [
        { userId: "alice", joinedAt: "2026-10-12T01:10:00.000Z", presence_ref: "ref-2" },
      ],
    };

    const result = flattenPresenceState(state);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ userId: "alice", presenceRef: "ref-2" });
  });

  it("sorts sessions by joined time ascending", () => {
    const state = {
      "bob:ref-2": [{ userId: "bob", joinedAt: "2026-10-12T01:02:00.000Z", presence_ref: "ref-2" }],
      "alice:ref-1": [
        { userId: "alice", joinedAt: "2026-10-12T01:00:00.000Z", presence_ref: "ref-1" },
      ],
    };

    expect(flattenPresenceState(state).map((session) => session.userId)).toEqual(["alice", "bob"]);
  });

  it("ignores malformed or empty entries", () => {
    const state = {
      broken: [null, {}, { userId: 42 }, "nope"],
      valid: [{ userId: "alice", joinedAt: "2026-10-12T01:00:00.000Z", presence_ref: "ref-1" }],
    };

    expect(flattenPresenceState(state)).toHaveLength(1);
  });

  it("handles an empty state", () => {
    expect(flattenPresenceState({})).toEqual([]);
  });
});
