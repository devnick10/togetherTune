import { isRouteErrorResponse, useRouteError } from "react-router";

import { ErrorState } from "../components/ui/ErrorState";

export function RouteErrorPage() {
  const error = useRouteError();

  let description = "An unexpected error occurred. Please try again.";
  if (import.meta.env.DEV) {
    if (isRouteErrorResponse(error)) {
      description = `${error.status} ${error.statusText}`;
    } else if (error instanceof Error) {
      description = error.message;
    }
  }

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6">
      <ErrorState title="Something went wrong" description={description} />
    </div>
  );
}
