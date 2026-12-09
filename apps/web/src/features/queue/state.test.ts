import { describe, expect, it } from "vitest";

import { parseQueueSnapshot } from "./state";

const rawEntry = {
  id: "11111111-1111-1111-1111-111111111111",
  position: 1,
  track_id: "sample-tone-440",
  added_by: "00000000-0000-0000-0000-000000000001",
  added_by_name: "Alice",
  created_at: "2026-01-01T00:00:00.000Z",
};

describe("parseQueueSnapshot", () => {
  it("parses a valid snapshot and maps snake_case to client casing", () => {
    const parsed = parseQueueSnapshot({
      revision: 3,
      updated_by_name: "Bob",
      updated_at: "2026-01-02T00:00:00.000Z",
      entries: [rawEntry],
    });
    expect(parsed).toEqual({
      revision: 3,
      updatedByName: "Bob",
      updatedAt: "2026-01-02T00:00:00.000Z",
      entries: [
        {
          id: rawEntry.id,
          position: 1,
          trackId: "sample-tone-440",
          addedBy: "00000000-0000-0000-0000-000000000001",
          addedByName: "Alice",
          createdAt: "2026-01-01T00:00:00.000Z",
        },
      ],
    });
  });

  it("accepts an empty queue baseline", () => {
    expect(parseQueueSnapshot({ revision: 0, entries: [] })).toEqual({
      revision: 0,
      entries: [],
      updatedByName: null,
      updatedAt: null,
    });
  });

  it("defaults missing or null profile names to null", () => {
    const parsed = parseQueueSnapshot({
      revision: 1,
      entries: [{ ...rawEntry, added_by: null, added_by_name: null }],
    });
    expect(parsed?.entries[0]?.addedBy).toBeNull();
    expect(parsed?.entries[0]?.addedByName).toBeNull();
    expect(parsed?.updatedByName).toBeNull();
    expect(parsed?.updatedAt).toBeNull();
  });

  it.each([
    null,
    undefined,
    "nope",
    42,
    { revision: "1", entries: [] },
    { revision: 1.5, entries: [] },
    { revision: -1, entries: [] },
    { revision: 1 },
    { revision: 1, entries: "[]" },
    { revision: 1, entries: [null] },
    { revision: 1, entries: [{ ...rawEntry, id: "" }] },
    { revision: 1, entries: [{ ...rawEntry, position: 0 }] },
    { revision: 1, entries: [{ ...rawEntry, track_id: "" }] },
    { revision: 1, entries: [{ ...rawEntry, created_at: "" }] },
  ] as const)("rejects malformed snapshot %#", (raw) => {
    expect(parseQueueSnapshot(raw)).toBeNull();
  });
});
