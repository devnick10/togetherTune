import { useQuery } from "@tanstack/react-query";

import { listRecentListening } from "./api";
import { socialKeys } from "./keys";

/** Recent listening sessions for the current user, newest first. */
export function useRecentListening() {
  const query = useQuery({
    queryKey: socialKeys.recentListening(),
    queryFn: listRecentListening,
  });

  return {
    entries: query.data ?? [],
    isPending: query.isPending,
    isError: query.isError,
    isSuccess: query.isSuccess,
  };
}
