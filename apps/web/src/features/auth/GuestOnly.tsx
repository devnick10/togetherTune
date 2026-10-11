import { Navigate, Outlet } from "react-router";

import { LoadingState } from "../../components/ui/LoadingState";
import { useAuth } from "./useAuth";

export function GuestOnly() {
  const { status } = useAuth();

  if (status === "loading") {
    return <LoadingState label="Loading…" />;
  }

  if (status === "authenticated") {
    return <Navigate to="/" replace />;
  }

  return <Outlet />;
}
