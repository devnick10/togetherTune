const SOCIAL_ERROR_MESSAGES: ReadonlyArray<{ match: string; message: string }> = [
  {
    match: "cannot friend self",
    message: "You can't send a friend request to yourself.",
  },
  {
    match: "duplicate request",
    message: "A friend request between you and this person already exists.",
  },
  { match: "already friends", message: "You are already friends with this person." },
  { match: "invalid target", message: "That person could not be found." },
  { match: "not a participant", message: "You can't change someone else's friendship." },
  { match: "invalid state", message: "That friend request is no longer pending." },
  { match: "invalid friendship", message: "That friend request no longer exists." },
  { match: "invalid notification", message: "That notification is not supported." },
  { match: "invalid ids", message: "That request was too large. Please try again." },
  {
    match: "rate limited",
    message: "You're doing that too often. Please wait a few minutes and try again.",
  },
  { match: "not authenticated", message: "Your session expired. Please sign in again." },
  { match: "failed to fetch", message: "Network error. Check your connection and try again." },
];

export const GENERIC_SOCIAL_ERROR = "Something went wrong. Please try again.";

export function getSocialErrorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  const normalized = raw.toLowerCase().replaceAll("_", " ");
  if (!normalized) {
    return GENERIC_SOCIAL_ERROR;
  }
  const match = SOCIAL_ERROR_MESSAGES.find((entry) => normalized.includes(entry.match));
  return match ? match.message : GENERIC_SOCIAL_ERROR;
}
