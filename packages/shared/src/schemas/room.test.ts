import { describe, expect, it } from "vitest";

import { inviteCodeSchema, roomNameSchema } from "./index";

describe("roomNameSchema", () => {
  it("trims surrounding whitespace", () => {
    expect(roomNameSchema.parse("  late night  ")).toBe("late night");
  });

  it("requires a non-empty name", () => {
    const result = roomNameSchema.safeParse("");
    expect(result.success).toBe(false);
  });

  it("rejects names longer than 60 characters", () => {
    const result = roomNameSchema.safeParse("a".repeat(61));
    expect(result.success).toBe(false);
  });
});

describe("inviteCodeSchema", () => {
  it("lowercases a valid hex code", () => {
    expect(inviteCodeSchema.parse("AB12CD34EF56AB12CD34EF56AB12CD34EF56")).toBe(
      "ab12cd34ef56ab12cd34ef56ab12cd34ef56",
    );
  });

  it("trims whitespace", () => {
    expect(inviteCodeSchema.parse("  abc123def  ")).toBe("abc123def");
  });

  it("rejects codes that are too short", () => {
    expect(inviteCodeSchema.safeParse("abc").success).toBe(false);
  });

  it("rejects codes with invalid characters", () => {
    expect(inviteCodeSchema.safeParse("zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz!").success).toBe(false);
  });
});
