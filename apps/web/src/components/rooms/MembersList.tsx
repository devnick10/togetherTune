import type { RoomMember } from "../../features/rooms/types";

type MembersListProps = {
  members: RoomMember[];
  currentUserId?: string;
};

function displayName(member: RoomMember, currentUserId?: string): string {
  if (member.user_id === currentUserId) {
    return "You";
  }
  const profile = member.profiles;
  if (profile) {
    return profile.display_name.trim() || profile.username;
  }
  return "Room member";
}

export function MembersList({ members, currentUserId }: MembersListProps) {
  return (
    <section aria-labelledby="members-heading" className="flex flex-col gap-3">
      <h2 id="members-heading" className="text-sm font-semibold text-zinc-200">
        Members
      </h2>
      <ul className="flex flex-col gap-2">
        {members.map((member) => (
          <li
            key={member.user_id}
            className="flex items-center justify-between gap-2 rounded-md border border-zinc-800 bg-zinc-900/60 px-3 py-2"
          >
            <span className="truncate text-sm text-zinc-200">
              {displayName(member, currentUserId)}
            </span>
            <span className="shrink-0 text-xs text-zinc-500">
              {member.role === "owner" ? "Owner" : "Member"}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
