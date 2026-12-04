"use client";

import Link from "next/link";
import { CAUSE_LABELS } from "@/lib/labels";
import { downloadJson, downloadMarkdown } from "@/lib/download";
import { summarizeReport } from "@/lib/report-summary";
import type { IncidentReport } from "@/schemas/report";
import { ArrowRightIcon, CrossIcon } from "./icons";

const Stat = ({ value, caption }: { value: React.ReactNode; caption: string }) => (
  <div className="rounded-lg border border-edge p-3">
    <div className="text-xl font-medium leading-tight">{value}</div>
    <div className="mt-1 text-xs text-ink-2">{caption}</div>
  </div>
);

/** The dashboard's compact view of the incident report. */
export function ReportSummaryCard({ report }: { report: IncidentReport }) {
  const s = summarizeReport(report);
  const others = report.rankedCauses.slice(1);

  return (
    <section
      aria-labelledby="report-title"
      className="rounded-lg border border-edge bg-surface p-5"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id="report-title" className="text-base font-semibold">
            Incident report
          </h2>
          <p className="mt-0.5 font-mono text-xs text-ink-2">
            {s.shortId} · sim time {s.simTime}
          </p>
        </div>
        {report.degraded && (
          <span className="shrink-0 rounded-full border border-warn-edge bg-warn-bg px-2.5 py-1 text-xs font-medium text-warn">
            ! Degraded mode
          </span>
        )}
      </div>

      <div className="mt-4 rounded-lg bg-grid/60 p-4">
        <div className="text-[11px] font-medium uppercase tracking-wider text-ink-2">
          Most likely cause
        </div>
        <div className="mt-1 flex items-baseline justify-between gap-3">
          <span className="text-lg font-medium">{s.topCause}</span>
          <span className="shrink-0 whitespace-nowrap font-mono text-xs text-ink-2">
            score {s.topScore.toFixed(2)}
          </span>
        </div>
        <div
          className="mt-2 h-1.5 overflow-hidden rounded-full bg-grid"
          role="img"
          aria-label={`Score ${s.topScore} of 1`}
        >
          <div className="h-full bg-accent" style={{ width: `${s.topScore * 100}%` }} />
        </div>
        <ul className="mt-3 space-y-1 text-sm">
          {others.map((c) => (
            <li key={c.causeId} className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 text-ink-2">
                {CAUSE_LABELS[c.causeId]}
                {c.score < 0.7 && (
                  <span className="rounded bg-grid px-1.5 py-0.5 text-[11px]">Ruled out</span>
                )}
              </span>
              <span className="font-mono text-xs text-ink-2">{c.score.toFixed(2)}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="mt-3 grid grid-cols-3 gap-2">
        <Stat
          value={
            <span className="flex items-center gap-1.5">
              {s.critical}
              <span className="inline-flex items-center gap-0.5 text-xs font-medium text-critical">
                <CrossIcon size={11} /> Critical
              </span>
            </span>
          }
          caption={`Risk flags, ${s.warning} warning`}
        />
        <Stat
          value={
            <>
              {s.verified}/{s.verifiedOf} <span className="text-sm text-good">✓</span>
            </>
          }
          caption="Claims verified"
        />
        <Stat value={s.rejected} caption={s.rejectedCaption} />
      </div>

      {s.topRisk && (
        <p className="mt-3 text-sm">
          <strong>Top risk:</strong>{" "}
          <span className="text-critical">
            <CrossIcon size={11} />
          </span>{" "}
          {s.topRisk.message}
        </p>
      )}

      <div className="no-print mt-4 flex flex-wrap items-center gap-2">
        <Link
          href="/report"
          className="inline-flex items-center gap-2 rounded-md bg-navy px-4 py-2 text-sm font-medium text-navy-ink hover:opacity-90"
        >
          Open full report <ArrowRightIcon size={14} />
        </Link>
        <button
          type="button"
          onClick={() => downloadMarkdown(report)}
          className="rounded-md border border-edge px-3 py-2 text-sm hover:bg-grid"
        >
          Markdown
        </button>
        <button
          type="button"
          onClick={() => downloadJson(report)}
          className="rounded-md border border-edge px-3 py-2 text-sm hover:bg-grid"
        >
          JSON
        </button>
      </div>

      <p className="mt-4 text-xs text-ink-2">{report.disclaimer}</p>
    </section>
  );
}
