import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router";

import { LeaveRoomButton } from "../components/rooms/LeaveRoomButton";
import { MembersList } from "../components/rooms/MembersList";
import { PlaybackBar } from "../components/playback/PlaybackBar";
import { PlaylistPanel } from "../components/playback/PlaylistPanel";
import { RoomSocialPanel } from "../components/social/RoomSocialPanel";
import { EmptyState } from "../components/ui/EmptyState";
import { ErrorState } from "../components/ui/ErrorState";
import { LoadingState } from "../components/ui/LoadingState";
import { InvitePanel } from "../features/rooms/InvitePanel";
import { getRoom, listRoomMembers } from "../features/rooms/api";
import { roomKeys } from "../features/rooms/keys";
import { useRoomRealtimeSync } from "../features/rooms/useRoomRealtimeSync";
import { useRealtimePresence } from "../features/presence/useRealtimePresence";
import { useAuth } from "../features/auth/useAuth";

export function RoomPage() {
  const { roomId } = useParams<{ roomId: string }>();
  const { user } = useAuth();

  const roomQuery = useQuery({
    queryKey: roomKeys.detail(roomId ?? ""),
    queryFn: () => getRoom(roomId ?? ""),
    enabled: Boolean(roomId),
  });

  const membersQuery = useQuery({
    queryKey: roomKeys.members(roomId ?? ""),
    queryFn: () => listRoomMembers(roomId ?? ""),
    enabled: Boolean(roomId),
  });

  const presence = useRealtimePresence(roomId ?? "", user?.id ?? "");
  useRoomRealtimeSync(roomId);

  if (roomQuery.isPending || membersQuery.isPending) {
    return <LoadingState label="Loading room" />;
  }

  if (roomQuery.isError || membersQuery.isError) {
    return (
      <ErrorState
        title="Could not load the room"
        description="Please check your connection and try again."
        action={
          <Link to="/" className="text-sm text-violet-400 hover:text-violet-300">
            Back to home
          </Link>
        }
      />
    );
  }

  if (roomQuery.isSuccess && roomQuery.data === null) {
    return (
      <EmptyState
        title="Room not found"
        description="This room doesn't exist, is no longer active, or you don't have access to it."
        action={
          <Link to="/" className="text-sm text-violet-400 hover:text-violet-300">
            Back to home
          </Link>
        }
      />
    );
  }

  const room = roomQuery.data!;
  const members = membersQuery.data ?? [];
  const currentMember = members.find((member) => member.user_id === user?.id);
  const isOwner = currentMember?.role === "owner";

  const onlineUserIds = new Set(presence.map((session) => session.userId));
  const onlineCount = members.filter((member) => onlineUserIds.has(member.user_id)).length;

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-1">
        <p className="text-xs font-medium uppercase tracking-wide text-zinc-500">Listening room</p>
        <h1 className="text-2xl font-semibold text-zinc-50">{room.name}</h1>
        <p className="text-sm text-zinc-400">
          {members.length}/{room.max_members} member
          {room.max_members === 1 ? "" : "s"} · {onlineCount} online
        </p>
      </header>

      <PlaybackBar roomId={room.id} />

      <PlaylistPanel roomId={room.id} />

      <RoomSocialPanel roomId={room.id} currentUserId={user?.id} />

      <MembersList members={members} currentUserId={user?.id} onlineUserIds={onlineUserIds} />

      {isOwner ? <InvitePanel roomId={room.id} /> : null}

      <LeaveRoomButton roomId={room.id} />
    </div>
  );
}
