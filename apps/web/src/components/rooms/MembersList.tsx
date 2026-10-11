import { cn } from "../../lib/cn";
import { roomMemberName } from "../../features/rooms/roomMemberName";
import type { RoomMember } from "../../features/rooms/types";

type MembersListProps = {
  members: RoomMember[];
  currentUserId?: string;
  onlineUserIds?: ReadonlySet<string>;
};

export function MembersList({
  members,
  currentUserId,
  onlineUserIds = new Set(),
}: MembersListProps) {
  return (
    <section aria-labelledby="members-heading" className="flex flex-col gap-3">
      <h2 id="members-heading" className="text-sm font-semibold text-zinc-200">
        Members
      </h2>
      <ul className="flex flex-col gap-2">
        {members.map((member) => {
          const isOnline = onlineUserIds.has(member.user_id);
          const label = isOnline ? `${roomMemberName(member, currentUserId)} is online` : undefined;
          return (
            <li
              key={member.user_id}
              className="flex items-center justify-between gap-2 rounded-md border border-zinc-800 bg-zinc-900/60 px-3 py-2"
            >
              <span className="flex min-w-0 items-center gap-2">
                <span
                  aria-hidden
                  title={label}
                  className={cn(
                    "size-2 shrink-0 rounded-full",
                    isOnline ? "bg-emerald-400 animate-pulse" : "bg-zinc-600",
                  )}
                />
                <span
                  className={cn("truncate text-sm", isOnline ? "text-zinc-100" : "text-zinc-400")}
                >
                  {roomMemberName(member, currentUserId)}
                </span>
              </span>
              <span className="shrink-0 text-xs text-zinc-500">
                {member.role === "owner" ? "Owner" : "Member"}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
