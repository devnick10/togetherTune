import type { ReactNode } from "react";

import { cn } from "../../lib/cn";

type EmptyStateProps = {
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
};

export function EmptyState({ title, description, action, className }: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-zinc-800 bg-zinc-900/40 p-8 text-center",
        className,
      )}
    >
      <h2 className="text-base font-semibold text-zinc-100">{title}</h2>
      {description ? <p className="max-w-md text-sm text-zinc-400">{description}</p> : null}
      {action ? <div className="pt-1">{action}</div> : null}
    </div>
  );
}
