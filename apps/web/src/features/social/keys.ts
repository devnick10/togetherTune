export const socialKeys = {
  all: ["social"] as const,
  friends: () => [...socialKeys.all, "friends"] as const,
  notifications: () => [...socialKeys.all, "notifications"] as const,
  recentListening: () => [...socialKeys.all, "recent-listening"] as const,
};
