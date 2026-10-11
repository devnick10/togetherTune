import { inviteCodeSchema } from "@togethertune/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router";

import { Button } from "../../components/ui/Button";
import { TextField } from "../../components/ui/TextField";
import { redeemInvite } from "./api";
import { getRoomErrorMessage } from "./errors";
import { roomKeys } from "./keys";

export function JoinRoomForm() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [code, setCode] = useState("");
  const [fieldError, setFieldError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | null>(null);

  const { mutate, isPending } = useMutation({
    mutationFn: redeemInvite,
    onSuccess: (roomId) => {
      queryClient.invalidateQueries({ queryKey: roomKeys.list() });
      navigate(`/rooms/${roomId}`, { replace: true });
    },
    onError: (error) => {
      setFormError(getRoomErrorMessage(error));
    },
  });

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const result = inviteCodeSchema.safeParse(code);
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
        id="invite-code"
        label="Invite code"
        value={code}
        onValueChange={setCode}
        error={fieldError}
        hint="Paste the code the room owner shared with you."
        placeholder="abc123…"
        autoComplete="off"
        spellCheck={false}
        required
      />

      <Button type="submit" isLoading={isPending} className="w-full sm:w-auto">
        {isPending ? "Joining…" : "Join room"}
      </Button>
    </form>
  );
}
