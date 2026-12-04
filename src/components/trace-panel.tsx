import { AGENT_LABELS } from "@/lib/labels";
import { AlertIcon, CheckIcon, CrossIcon } from "./icons";
import type { InvestigationState } from "./use-investigation";

const pretty = (value: unknown) => JSON.stringify(value, null, 2);

const STATUS = {
  ok: { label: "OK", Icon: CheckIcon, badge: "bg-good-bg text-good", circle: "bg-good-bg text-good" },
  degraded: {
    label: "Degraded",
    Icon: AlertIcon,
    badge: "bg-warn-bg text-warn",
    circle: "bg-warn-bg text-warn",
  },
  failed: {
    label: "Failed",
    Icon: CrossIcon,
    badge: "bg-critical-bg text-critical",
    circle: "bg-critical-bg text-critical",
  },
} as const;

const AFTER = ["Engineering", "Knowledge", "Diagnosis", "Verification"];

export function TracePanel({ state }: { state: InvestigationState }) {
  const { status, trace, error } = state;
  const totalMs = trace.reduce((sum, step) => sum + step.durationMs, 0);

  return (
    <section aria-labelledby="trace-title" className="rounded-lg border border-edge bg-surface p-5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="trace-title" className="text-base font-semibold">
          Agent trace
        </h2>
        {trace.length > 0 && (
          <span className="font-mono text-xs text-ink-2">
            total {Math.round(totalMs).toLocaleString("en-US")} ms
          </span>
        )}
      </div>
      <p className="mt-1 text-xs text-ink-2">
        What each agent received, produced, and how long it took.
      </p>

      <div aria-live="polite" className="mt-4">
        {status === "idle" && (
          <p className="text-sm text-ink-2">
            Press <strong className="text-ink">Investigate</strong> to run the agents on the latest
            readings.
          </p>
        )}
        <ol className="space-y-3">
          {trace.map((step, i) => {
            const display = STATUS[step.status];
            return (
              <li key={i} className="flex gap-3">
                <span
                  className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${display.circle}`}
                >
                  <display.Icon size={13} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                    <span className="font-medium">{AGENT_LABELS[step.agent]}</span>
                    {step.attempt === 2 && (
                      <span className="rounded bg-accent-bg px-1.5 py-0.5 text-[11px] text-accent">
                        Retry
                      </span>
                    )}
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${display.badge}`}
                    >
                      <display.Icon size={11} /> {display.label}
                    </span>
                    <span className="ml-auto font-mono text-xs tabular-nums text-ink-2">
                      {Math.round(step.durationMs)} ms
                    </span>
                  </div>
                  {step.note && (
                    <p className="mt-2 rounded-md border border-warn-edge bg-warn-bg px-3 py-2 text-xs text-warn">
                      {step.note}
                    </p>
                  )}
                  <details className="mt-1">
                    <summary className="cursor-pointer text-xs text-ink-2">
                      Input and output
                    </summary>
                    <pre className="mt-2 max-h-64 overflow-auto rounded bg-page p-2 font-mono text-[11px]">
                      {`input: ${pretty(step.input)}\n\noutput: ${pretty(step.output)}`}
                    </pre>
                  </details>
                </div>
              </li>
            );
          })}
        </ol>
        {status === "running" && (
          <p className="mt-3 flex items-center gap-2 text-sm text-ink-2">
            <span
              aria-hidden
              className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-ink-2 border-t-transparent"
            />
            {trace.length === 0
              ? "Starting"
              : `Waiting for ${AFTER[trace.length - 1] ?? "the next agent"}`}
          </p>
        )}
        {status === "error" && (
          <p role="alert" className="mt-3 flex items-center gap-2 text-sm text-critical">
            <CrossIcon size={14} /> {error}
          </p>
        )}
      </div>
    </section>
  );
}
