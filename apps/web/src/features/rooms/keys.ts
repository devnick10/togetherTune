export const roomKeys = {
  all: ["rooms"] as const,
  list: () => [...roomKeys.all, "list"] as const,
  detail: (roomId: string) => [...roomKeys.all, "detail", roomId] as const,
  members: (roomId: string) => [...roomKeys.all, "members", roomId] as const,
};
