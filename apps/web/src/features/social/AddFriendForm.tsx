import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";

import { Button } from "../../components/ui/Button";
import { TextField } from "../../components/ui/TextField";
import { requestFriend, searchProfiles } from "./api";
import { getSocialErrorMessage } from "./errors";
import { socialKeys } from "./keys";
import type { Friendship, ProfileSearchResult } from "./types";

interface AddFriendFormProps {
  currentUserId: string;
  friendships: Friendship[];
}

export function AddFriendForm({ currentUserId, friendships }: AddFriendFormProps) {
  const queryClient = useQueryClient();
  const [username, setUsername] = useState("");
  const [results, setResults] = useState<ProfileSearchResult[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const relatedIds = new Set(friendships.map((friendship) => friendship.otherUserId));

  const search = useMutation({
    mutationFn: searchProfiles,
    onSuccess: (profiles) => {
      setResults(profiles.filter((profile) => profile.id !== currentUserId));
      setError(null);
      setNotice(null);
    },
    onError: (searchError) => setError(getSocialErrorMessage(searchError)),
  });

  const send = useMutation({
    mutationFn: requestFriend,
    onSuccess: (friendship) => {
      void queryClient.invalidateQueries({ queryKey: socialKeys.friends() });
      setNotice("Friend request sent.");
      setResults((current) =>
        current ? current.filter((profile) => profile.id !== friendship.otherUserId) : current,
      );
    },
    onError: (sendError) => setError(getSocialErrorMessage(sendError)),
  });

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = username.trim();
    if (trimmed.length === 0) {
      setError("Enter a username to search.");
      setResults(null);
      return;
    }
    setError(null);
    setNotice(null);
    search.mutate(trimmed);
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-3">
      <div className="flex items-end gap-2">
        <div className="flex-1">
          <TextField
            id="friend-username"
            label="Find people"
            value={username}
            onValueChange={setUsername}
            placeholder="username"
            autoComplete="off"
            spellCheck={false}
          />
        </div>
        <Button type="submit" isLoading={search.isPending}>
          Search
        </Button>
      </div>

      {error ? (
        <p
          role="alert"
          className="rounded-md border border-red-900/60 bg-red-950/40 px-3 py-2 text-sm text-red-200"
        >
          {error}
        </p>
      ) : null}

      {notice ? <p className="text-sm text-emerald-400">{notice}</p> : null}

      {results ? (
        results.length === 0 ? (
          <p className="text-sm text-zinc-500">No users matched that username.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {results.map((profile) => {
              const alreadyConnected = relatedIds.has(profile.id);
              return (
                <li
                  key={profile.id}
                  className="flex items-center justify-between gap-3 rounded-md border border-zinc-800 bg-zinc-900/60 px-3 py-2"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-sm text-zinc-100">
                      {profile.display_name}
                    </span>
                    <span className="block truncate text-xs text-zinc-500">
                      @{profile.username}
                    </span>
                  </span>
                  {alreadyConnected ? (
                    <span className="shrink-0 text-xs text-zinc-500">Already connected</span>
                  ) : (
                    <Button
                      className="shrink-0 px-3 py-1.5 text-xs"
                      isLoading={send.isPending && send.variables === profile.id}
                      onClick={() => {
                        setError(null);
                        send.mutate(profile.id);
                      }}
                    >
                      Add
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        )
      ) : null}
    </form>
  );
}
