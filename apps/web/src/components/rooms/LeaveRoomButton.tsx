import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useNavigate } from "react-router";

import { Button } from "../ui/Button";
import { leaveRoom } from "../../features/rooms/api";
import { getRoomErrorMessage } from "../../features/rooms/errors";
import { roomKeys } from "../../features/rooms/keys";

type LeaveRoomButtonProps = {
  roomId: string;
};

export function LeaveRoomButton({ roomId }: LeaveRoomButtonProps) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);

  const { mutate, isPending } = useMutation({
    mutationFn: (id: string) => leaveRoom(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: roomKeys.all });
      navigate("/");
    },
    onError: (requestError) => {
      setError(getRoomErrorMessage(requestError));
    },
  });

  return (
    <div className="flex flex-col gap-2">
      {error ? (
        <p role="alert" className="text-xs text-red-400">
          {error}
        </p>
      ) : null}
      <Button
        variant="danger"
        onClick={() => mutate(roomId)}
        isLoading={isPending}
        className="w-full sm:w-auto"
      >
        {isPending ? "Leaving…" : "Leave room"}
      </Button>
      <p className="text-xs text-zinc-500">
        Leaving closes the room for everyone and frees its single invite slot.
      </p>
    </div>
  );
}
