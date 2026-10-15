import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";

import { Button } from "../components/ui/Button";
import { EmptyState } from "../components/ui/EmptyState";
import { ErrorState } from "../components/ui/ErrorState";
import { LoadingState } from "../components/ui/LoadingState";
import { useAuth } from "../features/auth/useAuth";
import { AddFriendForm } from "../features/social/AddFriendForm";
import { cancelFriendRequest, respondToFriendRequest } from "../features/social/api";
import { getSocialErrorMessage } from "../features/social/errors";
import { socialKeys } from "../features/social/keys";
import { useFriendships } from "../features/social/useFriendships";

function PersonLine({
  name,
  username,
  children,
}: {
  name: string;
  username: string;
  children?: ReactNode;
}) {
  return (
    <li className="flex items-center justify-between gap-3 rounded-md border border-zinc-800 bg-zinc-900/60 px-3 py-2">
      <span className="min-w-0">
        <span className="block truncate text-sm text-zinc-100">{name}</span>
        <span className="block truncate text-xs text-zinc-500">@{username}</span>
      </span>
      {children ? <span className="flex shrink-0 gap-2">{children}</span> : null}
    </li>
  );
}

export function PeoplePage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const currentUserId = user?.id ?? "";

  const { friendships, isPending, isError } = useFriendships(currentUserId);
  const [actionError, setActionError] = useState<string | null>(null);

  const invalidate = () => void queryClient.invalidateQueries({ queryKey: socialKeys.friends() });

  const respond = useMutation({
    mutationFn: ({ id, accept }: { id: string; accept: boolean }) =>
      respondToFriendRequest(id, accept),
    onSuccess: invalidate,
    onError: (error) => setActionError(getSocialErrorMessage(error)),
  });

  const cancel = useMutation({
    mutationFn: cancelFriendRequest,
    onSuccess: invalidate,
    onError: (error) => setActionError(getSocialErrorMessage(error)),
  });

  const incoming = friendships.filter(
    (friendship) => friendship.status === "pending" && friendship.incoming,
  );
  const outgoing = friendships.filter(
    (friendship) => friendship.status === "pending" && !friendship.incoming,
  );
  const accepted = friendships.filter((friendship) => friendship.status === "accepted");

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold text-zinc-50">People</h1>
        <p className="text-sm text-zinc-400">Send and manage friend requests.</p>
      </header>

      <section
        aria-labelledby="add-friend-heading"
        className="rounded-lg border border-zinc-800 bg-zinc-900/60 p-5"
      >
        <h2 id="add-friend-heading" className="mb-3 text-base font-semibold text-zinc-100">
          Add a friend
        </h2>
        <AddFriendForm currentUserId={currentUserId} friendships={friendships} />
      </section>

      {actionError ? (
        <p
          role="alert"
          className="rounded-md border border-red-900/60 bg-red-950/40 px-3 py-2 text-sm text-red-200"
        >
          {actionError}
        </p>
      ) : null}

      {isPending ? <LoadingState label="Loading your people" /> : null}

      {isError ? (
        <ErrorState
          title="Could not load your connections"
          description="Please try again in a moment."
        />
      ) : null}

      {!isPending && !isError ? (
        <>
          <section aria-labelledby="requests-heading" className="flex flex-col gap-3">
            <h2 id="requests-heading" className="text-base font-semibold text-zinc-100">
              Requests
            </h2>
            {incoming.length === 0 && outgoing.length === 0 ? (
              <EmptyState
                title="No pending requests"
                description="Incoming and outgoing friend requests will appear here."
              />
            ) : null}
            {incoming.length > 0 ? (
              <ul className="flex flex-col gap-2">
                {incoming.map((friendship) => (
                  <PersonLine
                    key={friendship.id}
                    name={friendship.otherDisplayName}
                    username={friendship.otherUsername}
                  >
                    <Button
                      className="px-3 py-1.5 text-xs"
                      isLoading={respond.isPending}
                      onClick={() => {
                        setActionError(null);
                        respond.mutate({ id: friendship.id, accept: true });
                      }}
                    >
                      Accept
                    </Button>
                    <Button
                      variant="danger"
                      className="px-3 py-1.5 text-xs"
                      isLoading={respond.isPending}
                      onClick={() => {
                        setActionError(null);
                        respond.mutate({ id: friendship.id, accept: false });
                      }}
                    >
                      Decline
                    </Button>
                  </PersonLine>
                ))}
              </ul>
            ) : null}
            {outgoing.length > 0 ? (
              <ul className="flex flex-col gap-2">
                {outgoing.map((friendship) => (
                  <PersonLine
                    key={friendship.id}
                    name={friendship.otherDisplayName}
                    username={friendship.otherUsername}
                  >
                    <span className="self-center text-xs text-zinc-500">Pending</span>
                    <Button
                      variant="danger"
                      className="px-3 py-1.5 text-xs"
                      isLoading={cancel.isPending}
                      onClick={() => {
                        setActionError(null);
                        cancel.mutate(friendship.id);
                      }}
                    >
                      Cancel
                    </Button>
                  </PersonLine>
                ))}
              </ul>
            ) : null}
          </section>

          <section aria-labelledby="friends-heading" className="flex flex-col gap-3">
            <h2 id="friends-heading" className="text-base font-semibold text-zinc-100">
              Friends
            </h2>
            {accepted.length === 0 ? (
              <EmptyState
                title="No friends yet"
                description="Search for someone by username to send your first request."
              />
            ) : (
              <ul className="flex flex-col gap-2">
                {accepted.map((friendship) => (
                  <PersonLine
                    key={friendship.id}
                    name={friendship.otherDisplayName}
                    username={friendship.otherUsername}
                  />
                ))}
              </ul>
            )}
          </section>
        </>
      ) : null}
    </div>
  );
}
