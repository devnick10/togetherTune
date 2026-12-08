import { describe, expect, it } from "vitest";

import { playlistNameSchema } from "./index";

describe("playlistNameSchema", () => {
  it("trims surrounding whitespace", () => {
    expect(playlistNameSchema.parse("  night drive  ")).toBe("night drive");
  });

  it("requires a non-empty name", () => {
    expect(playlistNameSchema.safeParse("   ").success).toBe(false);
  });

  it("rejects names longer than 60 characters", () => {
    expect(playlistNameSchema.safeParse("a".repeat(61)).success).toBe(false);
  });
});
