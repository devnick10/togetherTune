export type RoomStatus = "active" | "closed";
export type RoomMemberRole = "owner" | "member";

export interface Room {
  id: string;
  name: string;
  created_by: string;
  status: RoomStatus;
  max_members: number;
  created_at: string;
  updated_at: string;
}

export interface RoomSummary {
  id: string;
  name: string;
  status: RoomStatus;
  max_members: number;
  role: RoomMemberRole;
  member_count: number;
  created_at: string;
  updated_at: string;
}

export interface ProfileSummary {
  id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
}

export interface RoomMember {
  room_id: string;
  user_id: string;
  role: RoomMemberRole;
  joined_at: string;
  left_at: string | null;
  profiles?: ProfileSummary | null;
}
