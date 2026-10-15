import { describe, expect, it } from "vitest";

import { isServiceRoleKey } from "./env";

function encodeBase64Url(value: unknown): string {
  return btoa(JSON.stringify(value)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function makeJwt(payload: Record<string, unknown>): string {
  return `${encodeBase64Url({ alg: "HS256", typ: "JWT" })}.${encodeBase64Url(payload)}.signature`;
}

describe("isServiceRoleKey", () => {
  it("detects a service-role JWT", () => {
    expect(isServiceRoleKey(makeJwt({ role: "service_role" }))).toBe(true);
  });

  it("ignores non-privileged JWTs", () => {
    expect(isServiceRoleKey(makeJwt({ role: "anon" }))).toBe(false);
    expect(isServiceRoleKey(makeJwt({ role: "authenticated" }))).toBe(false);
    expect(isServiceRoleKey(makeJwt({ sub: "abc" }))).toBe(false);
  });

  it("ignores opaque publishable keys and malformed input", () => {
    expect(isServiceRoleKey("sb_publishable_abc123")).toBe(false);
    expect(isServiceRoleKey("")).toBe(false);
    expect(isServiceRoleKey("   ")).toBe(false);
    expect(isServiceRoleKey("a.b.c")).toBe(false);
  });

  it("trims surrounding whitespace before checking", () => {
    expect(isServiceRoleKey(`  ${makeJwt({ role: "service_role" })}  `)).toBe(true);
  });
});
