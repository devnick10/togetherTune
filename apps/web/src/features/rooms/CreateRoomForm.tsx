import { roomNameSchema } from "@togethertune/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router";

import { Button } from "../../components/ui/Button";
import { TextField } from "../../components/ui/TextField";
import { createRoom } from "./api";
import { getRoomErrorMessage } from "./errors";
import { roomKeys } from "./keys";

export function CreateRoomForm() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [name, setName] = useState("");
  const [fieldError, setFieldError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | null>(null);

  const { mutate, isPending } = useMutation({
    mutationFn: createRoom,
    onSuccess: (room) => {
      queryClient.setQueryData(roomKeys.detail(room.id), room);
      queryClient.invalidateQueries({ queryKey: roomKeys.list() });
      navigate(`/rooms/${room.id}`, { replace: true });
    },
    onError: (error) => {
      setFormError(getRoomErrorMessage(error));
    },
  });

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const result = roomNameSchema.safeParse(name);
    if (!result.success) {
      setFieldError(result.error.issues[0]?.message);
      setFormError(null);
      return;
    }

    setFieldError(undefined);
    setFormError(null);
    mutate(result.data);
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
      {formError ? (
        <p
          role="alert"
          className="rounded-md border border-red-900/60 bg-red-950/40 px-3 py-2 text-sm text-red-200"
        >
          {formError}
        </p>
      ) : null}

      <TextField
        id="room-name"
        label="Room name"
        value={name}
        onValueChange={setName}
        error={fieldError}
        placeholder="e.g. Friday night session"
        autoComplete="off"
        required
      />

      <Button type="submit" isLoading={isPending} className="w-full sm:w-auto">
        {isPending ? "Creating…" : "Create room"}
      </Button>
    </form>
  );
}
