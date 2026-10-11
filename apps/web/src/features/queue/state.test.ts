import { describe, expect, it } from "vitest";

import { parseQueueSnapshot } from "./state";

const rawEntry = {
  id: "11111111-1111-1111-1111-111111111111",
  position: 1,
  track_id: "sample-tone-440",
  added_by: "00000000-0000-0000-0000-000000000001",
  created_at: "2026-01-01T00:00:00.000Z",
};

describe("parseQueueSnapshot", () => {
  it("parses a valid snapshot and maps snake_case to client casing", () => {
    const parsed = parseQueueSnapshot({ revision: 3, entries: [rawEntry] });
    expect(parsed).toEqual({
      revision: 3,
      entries: [
        {
          id: rawEntry.id,
          position: 1,
          trackId: "sample-tone-440",
          addedBy: "00000000-0000-0000-0000-000000000001",
          createdAt: "2026-01-01T00:00:00.000Z",
        },
      ],
    });
  });

  it("accepts an empty queue baseline", () => {
    expect(parseQueueSnapshot({ revision: 0, entries: [] })).toEqual({ revision: 0, entries: [] });
  });

  it("defaults a null added_by to null", () => {
    const parsed = parseQueueSnapshot({
      revision: 1,
      entries: [{ ...rawEntry, added_by: null }],
    });
    expect(parsed?.entries[0]?.addedBy).toBeNull();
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
