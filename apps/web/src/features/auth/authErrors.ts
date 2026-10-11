const AUTH_ERROR_MESSAGES: ReadonlyArray<{ match: string; message: string }> = [
  { match: "invalid login credentials", message: "Incorrect email or password." },
  {
    match: "email not confirmed",
    message: "Please confirm your email address before signing in.",
  },
  {
    match: "user already registered",
    message: "An account with this email already exists.",
  },
  { match: "password should be", message: "Password does not meet the requirements." },
  { match: "rate limit", message: "Too many attempts. Please wait and try again." },
  { match: "too many requests", message: "Too many attempts. Please wait and try again." },
  {
    match: "failed to fetch",
    message: "Network error. Check your connection and try again.",
  },
  {
    match: "email address is invalid",
    message: "Enter a valid email address.",
  },
];

export const GENERIC_AUTH_ERROR = "Something went wrong. Please try again.";

export function getAuthErrorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  const normalized = raw.toLowerCase();

  if (!normalized) {
    return GENERIC_AUTH_ERROR;
  }

  const match = AUTH_ERROR_MESSAGES.find((entry) => normalized.includes(entry.match));
  return match ? match.message : GENERIC_AUTH_ERROR;
}
