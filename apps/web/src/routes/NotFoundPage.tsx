import { Link } from "react-router";

export function NotFoundPage() {
  return (
    <div className="flex flex-col items-center justify-center gap-4 py-16 text-center">
      <p className="text-sm font-medium uppercase tracking-wide text-violet-400">404</p>
      <h1 className="text-2xl font-semibold text-zinc-50">Page not found</h1>
      <p className="max-w-md text-sm text-zinc-400">
        The page you are looking for does not exist or may have moved.
      </p>
      <Link
        to="/"
        className="rounded-md bg-violet-500 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-violet-400"
      >
        Back to home
      </Link>
    </div>
  );
}
