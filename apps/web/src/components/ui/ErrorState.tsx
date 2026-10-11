import type { ReactNode } from "react";

import { cn } from "../../lib/cn";

type ErrorStateProps = {
  title?: string;
  description?: string;
  action?: ReactNode;
  className?: string;
};

export function ErrorState({
  title = "Something went wrong",
  description = "Please try again. If the problem continues, reload the page.",
  action,
  className,
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className={cn(
        "flex flex-col items-center justify-center gap-3 rounded-lg border border-red-900/60 bg-red-950/30 p-8 text-center",
        className,
      )}
    >
      <h2 className="text-base font-semibold text-red-100">{title}</h2>
      <p className="max-w-md text-sm text-red-200/80">{description}</p>
      {action ? <div className="pt-1">{action}</div> : null}
    </div>
  );
}
