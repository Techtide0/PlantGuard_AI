"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CAUSE_LABELS } from "@/lib/labels";
import type { HistoryEntry } from "@/lib/history/store";

type State =
  | { status: "loading" }
  | { status: "hidden" }
  | { status: "error" }
  | { status: "ready"; entries: HistoryEntry[] };

const causeName = (cause: string | null) =>
  cause === null ? "No cause matched" : (cause in CAUSE_LABELS ? CAUSE_LABELS[cause as keyof typeof CAUSE_LABELS] : cause);

/**
 * Recent investigations from all visitors. Hidden when history is not
 * configured, and reloaded whenever a new report arrives (`refreshKey`).
 */
export function HistoryPanel({ refreshKey }: { refreshKey: string | null }) {
  const [state, setState] = useState<State>({ status: "loading" });

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/history", { signal: controller.signal })
      .then(async (response) => {
        const body = (await response.json()) as { configured?: boolean; entries?: HistoryEntry[] };
        if (body.configured === false) return setState({ status: "hidden" });
        if (!response.ok) return setState({ status: "error" });
        setState({ status: "ready", entries: body.entries ?? [] });
      })
      .catch(() => {
        if (!controller.signal.aborted) setState({ status: "error" });
      });
    return () => controller.abort();
  }, [refreshKey]);

  if (state.status === "hidden" || state.status === "loading") return null;

  return (
    <section aria-labelledby="history-title" className="rounded-lg border border-edge bg-surface p-5">
      <h2 id="history-title" className="text-base font-semibold">
        Recent investigations
      </h2>
      <p className="mt-1 text-xs text-ink-2">Shared by all visitors. Synthetic data only.</p>

      {state.status === "error" && (
        <p className="mt-3 text-sm text-ink-2">History is unavailable right now.</p>
      )}
      {state.status === "ready" && state.entries.length === 0 && (
        <p className="mt-3 text-sm text-ink-2">No investigations yet.</p>
      )}
      {state.status === "ready" && state.entries.length > 0 && (
        <ul className="mt-3 divide-y divide-edge">
          {state.entries.map((entry) => (
            <li key={entry.id}>
              <Link
                href={`/report/${entry.id}`}
                className="flex items-center justify-between gap-3 py-2 text-sm hover:bg-grid"
              >
                <span className="min-w-0">
                  <span className="block truncate font-medium">{causeName(entry.topCause)}</span>
                  <span className="block font-mono text-[11px] text-ink-2">
                    {new Date(entry.createdAt).toLocaleString([], {
                      month: "short",
                      day: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                    {entry.degraded && " · degraded"}
                  </span>
                </span>
                <span className="shrink-0 text-xs text-ink-2">
                  <span className="text-good">✓ {entry.verifiedCount}</span>
                  {entry.rejectedCount > 0 && <span> · ✕ {entry.rejectedCount}</span>}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
