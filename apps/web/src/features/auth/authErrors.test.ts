import { describe, expect, it } from "vitest";

import { GENERIC_AUTH_ERROR, getAuthErrorMessage } from "./authErrors";

describe("getAuthErrorMessage", () => {
  it("maps invalid credentials", () => {
    expect(getAuthErrorMessage(new Error("Invalid login credentials"))).toBe(
      "Incorrect email or password.",
    );
  });

  it("maps unconfirmed email", () => {
    expect(getAuthErrorMessage(new Error("Email not confirmed"))).toBe(
      "Please confirm your email address before signing in.",
    );
  });

  it("is case-insensitive", () => {
    expect(getAuthErrorMessage(new Error("RATE LIMIT EXCEEDED"))).toBe(
      "Too many attempts. Please wait and try again.",
    );
  });

  it("accepts a raw string error", () => {
    expect(getAuthErrorMessage("User already registered")).toBe(
      "An account with this email already exists.",
    );
  });

  it("falls back to a generic message for unknown errors", () => {
    expect(getAuthErrorMessage(new Error("boom"))).toBe(GENERIC_AUTH_ERROR);
  });

  it("falls back to a generic message for empty input", () => {
    expect(getAuthErrorMessage(undefined)).toBe(GENERIC_AUTH_ERROR);
    expect(getAuthErrorMessage(new Error(""))).toBe(GENERIC_AUTH_ERROR);
  });
});
