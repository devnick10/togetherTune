export interface PresenceSession {
  userId: string;
  joinedAt: string;
  presenceRef: string;
}

export type PresenceStateInput = Record<string, unknown>;

export function flattenPresenceState(state: PresenceStateInput): PresenceSession[] {
  const sessions: PresenceSession[] = [];

  for (const key of Object.keys(state)) {
    const value = state[key];
    if (!Array.isArray(value)) {
      continue;
    }
    for (const item of value) {
      if (typeof item !== "object" || item === null) {
        continue;
      }
      const candidate = item as Record<string, unknown>;
      const userId = candidate.userId;
      const joinedAt = candidate.joinedAt;
      const presenceRef = candidate.presence_ref;
      if (
        typeof userId === "string" &&
        typeof joinedAt === "string" &&
        typeof presenceRef === "string"
      ) {
        sessions.push({ userId, joinedAt, presenceRef });
      }
    }
  }

  const newestByUser = new Map<string, PresenceSession>();
  for (const session of sessions) {
    const existing = newestByUser.get(session.userId);
    if (!existing || session.joinedAt > existing.joinedAt) {
      newestByUser.set(session.userId, session);
    }
  }

  return [...newestByUser.values()].sort((a, b) => a.joinedAt.localeCompare(b.joinedAt));
}
