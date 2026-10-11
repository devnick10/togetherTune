import { describe, expect, it } from "vitest";

import { emailSchema, passwordSchema, PASSWORD_MAX_LENGTH } from "./auth";

describe("emailSchema", () => {
  it("trims and lowercases a valid email", () => {
    expect(emailSchema.parse("  USER@Example.com ")).toBe("user@example.com");
  });

  it("rejects an invalid email", () => {
    expect(emailSchema.safeParse("not-an-email").success).toBe(false);
  });

  it("rejects an empty email", () => {
    expect(emailSchema.safeParse("").success).toBe(false);
  });
});

describe("passwordSchema", () => {
  it("accepts a password at the minimum length", () => {
    expect(passwordSchema.safeParse("12345678").success).toBe(true);
  });

  it("rejects a password below the minimum length", () => {
    expect(passwordSchema.safeParse("short").success).toBe(false);
  });

  it("rejects a password above the maximum length", () => {
    expect(passwordSchema.safeParse("a".repeat(PASSWORD_MAX_LENGTH + 1)).success).toBe(false);
  });
});
