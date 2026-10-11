import { Link } from "react-router";

import type { RoomSummary } from "../../features/rooms/types";

type RoomCardProps = {
  room: RoomSummary;
};

export function RoomCard({ room }: RoomCardProps) {
  return (
    <Link
      to={`/rooms/${room.id}`}
      className="flex flex-col gap-2 rounded-lg border border-zinc-800 bg-zinc-900/60 p-4 transition-colors hover:border-zinc-700 hover:bg-zinc-900"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="truncate font-medium text-zinc-100">{room.name}</h2>
        <span
          className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${
            room.role === "owner" ? "bg-violet-500/15 text-violet-300" : "bg-zinc-800 text-zinc-400"
          }`}
        >
          {room.role === "owner" ? "Owner" : "Member"}
        </span>
      </div>
      <p className="text-xs text-zinc-500">
        {room.member_count}/{room.max_members} seat{room.max_members === 1 ? "" : "s"} filled
      </p>
    </Link>
  );
}
