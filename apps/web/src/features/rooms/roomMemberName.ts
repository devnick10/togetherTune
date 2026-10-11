import type { RoomMember } from "./types";

export function roomMemberName(member: RoomMember, currentUserId?: string): string {
  if (currentUserId && member.user_id === currentUserId) {
    return "You";
  }
  const profile = member.profiles;
  if (profile) {
    const name = profile.display_name.trim();
    if (name) {
      return name;
    }
    return profile.username;
  }
  return "Room member";
}
