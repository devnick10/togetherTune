import type { InputHTMLAttributes } from "react";

import { cn } from "../../lib/cn";

type TextFieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, "onChange" | "id"> & {
  id: string;
  label: string;
  error?: string;
  hint?: string;
  onValueChange: (value: string) => void;
};

export function TextField({
  id,
  label,
  error,
  hint,
  onValueChange,
  className,
  ...props
}: TextFieldProps) {
  const errorId = `${id}-error`;
  const hintId = `${id}-hint`;
  const describedBy = [error ? errorId : null, hint ? hintId : null].filter(Boolean).join(" ");

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium text-zinc-200">
        {label}
      </label>
      <input
        id={id}
        onChange={(event) => onValueChange(event.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy || undefined}
        className={cn(
          "w-full rounded-md border bg-zinc-900 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500",
          error ? "border-red-500" : "border-zinc-700",
          className,
        )}
        {...props}
      />
      {hint ? (
        <p id={hintId} className="text-xs text-zinc-500">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} className="text-xs text-red-400">
          {error}
        </p>
      ) : null}
    </div>
  );
}
