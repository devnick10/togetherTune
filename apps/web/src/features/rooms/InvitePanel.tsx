import { INVITE_DEFAULT_TTL_HOURS } from "@togethertune/shared";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";

import { Button } from "../../components/ui/Button";
import { createInvite } from "./api";
import { getRoomErrorMessage } from "./errors";

const TTL_DAYS = Math.floor(INVITE_DEFAULT_TTL_HOURS / 24);

type InvitePanelProps = {
  roomId: string;
};

export function InvitePanel({ roomId }: InvitePanelProps) {
  const [code, setCode] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const { mutate, isPending } = useMutation({
    mutationFn: (id: string) => createInvite(id),
    onSuccess: (newCode) => {
      setCode(newCode);
      setFormError(null);
      setCopied(false);
    },
    onError: (error) => {
      setFormError(getRoomErrorMessage(error));
    },
  });

  async function handleCopy() {
    if (!code) {
      return;
    }
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setFormError("Could not copy the code. Select it and copy manually.");
    }
  }

  return (
    <section aria-labelledby="invite-heading" className="flex flex-col gap-3">
      <h2 id="invite-heading" className="text-sm font-semibold text-zinc-200">
        Invite a friend
      </h2>

      {formError ? (
        <p
          role="alert"
          className="rounded-md border border-red-900/60 bg-red-950/40 px-3 py-2 text-sm text-red-200"
        >
          {formError}
        </p>
      ) : null}

      {code ? (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <code
            className="select-all rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-violet-300"
            aria-label="Invite code"
          >
            {code}
          </code>
          <Button variant="ghost" onClick={handleCopy} className="shrink-0">
            {copied ? "Copied!" : "Copy code"}
          </Button>
        </div>
      ) : (
        <Button
          variant="ghost"
          onClick={() => mutate(roomId)}
          isLoading={isPending}
          className="w-full sm:w-auto"
        >
          {isPending ? "Generating…" : "Generate invite code"}
        </Button>
      )}

      <p className="text-xs text-zinc-500">
        The code expires in {TTL_DAYS} days and can only be used once. Share it with the person you
        want to join this room.
      </p>
    </section>
  );
}
