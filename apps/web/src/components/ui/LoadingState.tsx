import { cn } from "../../lib/cn";
import { Spinner } from "./Spinner";

type LoadingStateProps = {
  label?: string;
  className?: string;
};

export function LoadingState({ label = "Loading…", className }: LoadingStateProps) {
  return (
    <div
      className={cn(
        "flex min-h-40 flex-col items-center justify-center gap-3 text-zinc-400",
        className,
      )}
    >
      <Spinner label={label} />
      <p className="text-sm">{label}</p>
    </div>
  );
}
