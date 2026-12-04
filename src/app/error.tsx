"use client";

import Link from "next/link";

/** Shown if something in the page throws, so the app never ends on a blank screen. */
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="mx-auto max-w-xl px-6 py-16">
      <h1 className="text-xl font-semibold">Something went wrong</h1>
      <p className="mt-2 text-sm text-ink-2">
        The page hit an unexpected error. The simulation and investigations run in your browser and
        on the server separately, so reloading is safe.
      </p>
      {error.digest && <p className="mt-2 font-mono text-xs text-ink-2">Reference: {error.digest}</p>}
      <div className="mt-5 flex gap-3">
        <button
          type="button"
          onClick={reset}
          className="rounded-md bg-accent-solid px-4 py-2 text-sm font-semibold text-on-accent hover:opacity-90"
        >
          Try again
        </button>
        <Link href="/" className="rounded-md border border-edge px-4 py-2 text-sm hover:bg-grid">
          Back to the plant
        </Link>
      </div>
    </main>
  );
}
