"use client";

import { useState } from "react";
import { PLANT_CONFIG } from "@/engineering/plant-config";
import { CAUSE_LABELS } from "@/lib/labels";
import { formatClock, formatValue } from "@/lib/report-markdown";
import { summarizeReport } from "@/lib/report-summary";
import type { Claim } from "@/schemas/claim";
import type { IncidentReport } from "@/schemas/report";
import { AlertIcon, CheckIcon, CrossIcon, InfoIcon } from "./icons";

const PREVIEW_ROWS = 10;

const KIND_STYLE: Record<Claim["kind"], string> = {
  observation: "bg-grid text-ink",
  cause: "bg-accent-bg text-accent",
  action: "bg-good-bg text-good",
};

const SECTIONS = [
  ["risk", "Risk flags"],
  ["causes", "Causes and claims"],
  ["rejected", "Rejected claims"],
  ["timeline", "Timeline"],
  ["uncertainty", "Uncertainty"],
  ["procedures", "Procedures"],
  ["evidence", "Evidence"],
] as const;

function Section({ id, title, aside, children }: { id: string; title: string; aside?: string; children: React.ReactNode }) {
  return (
    <section id={id} className="mt-8 scroll-mt-4">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h3 className="text-xs font-medium uppercase tracking-wider text-ink-2">{title}</h3>
        {aside && <span className="text-xs text-ink-2">{aside}</span>}
      </div>
      {children}
    </section>
  );
}

function SummaryCard({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-edge p-4">
      <div className="text-xs text-ink-2">{label}</div>
      <div className="mt-1 text-base font-medium">{children}</div>
    </div>
  );
}

function ClaimCard({
  claim,
  report,
  onJump,
}: {
  claim: Claim;
  report: IncidentReport;
  onJump: (id: string) => void;
}) {
  const known = new Set(report.evidence.map((e) => e.id));
  return (
    <li className="rounded-lg border border-edge bg-surface p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span
          className={`rounded px-1.5 py-0.5 text-[11px] font-medium uppercase tracking-wide ${KIND_STYLE[claim.kind]}`}
        >
          {claim.kind}
        </span>
        <span className="inline-flex items-center gap-1 text-xs font-medium text-good">
          <CheckIcon size={12} /> Verified
        </span>
        <span className="ml-auto font-mono text-xs text-ink-2">
          confidence {Math.round(claim.confidence * 100)}%
        </span>
      </div>
      <p className="mt-2 text-sm">{claim.text}</p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {claim.evidenceIds.map((id) => (
          <a
            key={id}
            href={`#ev-${id}`}
            onClick={(e) => {
              if (!known.has(id)) return;
              e.preventDefault();
              onJump(id);
            }}
            className="rounded border border-accent/20 bg-accent-bg px-1.5 py-0.5 font-mono text-[11px] text-accent hover:underline"
          >
            {id}
          </a>
        ))}
      </div>
    </li>
  );
}

export function ReportView({ report }: { report: IncidentReport }) {
  const summary = summarizeReport(report);
  const plausible = PLANT_CONFIG.analysis.plausibleScore;
  const [showAll, setShowAll] = useState(false);
  const rows = report.evidence;

  const jumpToEvidence = (id: string) => {
    setShowAll(true);
    // Wait for the hidden rows to render before scrolling.
    requestAnimationFrame(() => {
      const row = document.getElementById(`ev-${id}`);
      row?.scrollIntoView({ behavior: "smooth", block: "center" });
      history.replaceState(null, "", `#ev-${id}`);
    });
  };

  return (
    <article className="rounded-xl border border-edge bg-surface p-6 sm:p-8">
      <header className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="text-3xl font-medium tracking-tight">Incident report</h2>
        <span className="font-mono text-xs text-ink-2">
          {summary.shortId} · sim time {summary.simTime} · window {summary.window}
        </span>
      </header>

      <p className="mt-4 flex items-center gap-2 text-sm text-ink-2">
        <InfoIcon size={14} /> {report.disclaimer}
      </p>

      {report.degraded && (
        <div className="mt-4 flex gap-4 rounded-lg border border-warn-edge bg-warn-bg px-4 py-3 text-sm text-warn">
          <strong className="shrink-0">! Degraded mode.</strong>
          <span>{summary.degradedText}</span>
        </div>
      )}

      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <SummaryCard label="Most likely cause">{summary.topCause}</SummaryCard>
        <SummaryCard label="Risk flags">
          <span className="text-critical">
            <CrossIcon size={14} /> {summary.critical} critical
          </span>{" "}
          <span className="text-ink-2">·</span>{" "}
          <span className="text-warn">! {summary.warning} warning</span>
        </SummaryCard>
        <SummaryCard label="Claims">
          <span className="text-good">
            <CheckIcon size={14} /> {summary.verified} verified
          </span>{" "}
          <span className="text-ink-2">·</span>{" "}
          <span>
            <CrossIcon size={14} /> {summary.rejected} rejected
          </span>
        </SummaryCard>
      </div>

      <nav aria-label="Report sections" className="no-print mt-5 border-t border-edge pt-4 text-sm">
        <ul className="flex flex-wrap gap-x-5 gap-y-1">
          {SECTIONS.map(([id, label]) => (
            <li key={id}>
              <a href={`#${id}`} className="text-accent underline">
                {label}
              </a>
            </li>
          ))}
        </ul>
      </nav>

      <Section id="risk" title="Risk flags">
        {report.riskFlags.length === 0 ? (
          <p className="text-sm text-ink-2">None.</p>
        ) : (
          <ul className="space-y-2">
            {report.riskFlags.map((f, i) => (
              <li key={i} className="flex items-center gap-3 text-sm">
                <span
                  className={`inline-flex w-24 shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                    f.level === "critical"
                      ? "bg-critical-bg text-critical"
                      : f.level === "warning"
                        ? "bg-warn-bg text-warn"
                        : "bg-grid text-ink-2"
                  }`}
                >
                  {f.level === "critical" ? <CrossIcon size={11} /> : <AlertIcon size={11} />}
                  {f.level === "critical" ? "Critical" : f.level === "warning" ? "Warning" : "Info"}
                </span>
                {f.message}
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section id="causes" title="Ranked causes">
        <ol className="space-y-3">
          {report.rankedCauses.map((cause, i) => {
            const ruledOut = cause.score < plausible;
            const header = (
              <div className="flex items-center gap-3">
                <span className="text-sm text-ink-2">{i + 1}</span>
                <span className="text-base font-medium">{CAUSE_LABELS[cause.causeId]}</span>
                {ruledOut && (
                  <span className="rounded bg-grid px-1.5 py-0.5 text-[11px] text-ink-2">
                    Ruled out
                  </span>
                )}
                <span className="ml-auto flex items-center gap-3">
                  <span
                    className="h-1.5 w-24 overflow-hidden rounded-full bg-grid"
                    role="img"
                    aria-label={`Score ${cause.score} of 1`}
                  >
                    <span
                      className={`block h-full ${ruledOut ? "bg-ink-2" : "bg-accent"}`}
                      style={{ width: `${cause.score * 100}%` }}
                    />
                  </span>
                  <span className="font-mono text-xs text-ink-2">
                    score {cause.score.toFixed(2)}
                  </span>
                </span>
              </div>
            );
            return (
              <li
                key={cause.causeId}
                className={`rounded-xl border p-4 ${
                  cause.claims.length > 0 ? "border-accent/25 bg-accent-bg/40" : "border-edge"
                }`}
              >
                {header}
                {cause.claims.length > 0 && (
                  <ul className="mt-3 space-y-2">
                    {cause.claims.map((c) => (
                      <ClaimCard key={c.id} claim={c} report={report} onJump={jumpToEvidence} />
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ol>
        {report.observations.length > 0 && (
          <>
            <h4 className="mb-2 mt-5 text-xs font-medium uppercase tracking-wider text-ink-2">
              Other observations
            </h4>
            <ul className="space-y-2">
              {report.observations.map((c) => (
                <ClaimCard key={c.id} claim={c} report={report} onJump={jumpToEvidence} />
              ))}
            </ul>
          </>
        )}
      </Section>

      <Section id="rejected" title="Rejected claims">
        {report.rejectedClaims.length === 0 ? (
          <p className="text-sm text-ink-2">None. Every claim passed verification.</p>
        ) : (
          <ul className="space-y-2">
            {report.rejectedClaims.map((r, i) => (
              <li key={i} className="rounded-lg border border-critical-edge bg-critical-bg p-4 text-sm">
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1 font-medium text-critical">
                    <CrossIcon size={13} /> Rejected
                  </span>
                  <span className="text-xs text-ink-2">
                    {r.attempt === 1 ? "first pass" : "retry"}
                    {r.attempt === 1 && summary.retried && summary.rejectedAfterRetry === 0
                      ? " · fixed on retry"
                      : ""}
                  </span>
                </div>
                <p className="mt-1 italic">“{r.claim.text}”</p>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-xs">
                  {r.reasons.map((reason, j) => (
                    <li key={j}>
                      <span className="font-mono">{reason.rule}</span>: {reason.detail}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section id="timeline" title="Timeline">
        <ol className="space-y-2 border-l-2 border-edge pl-4 text-sm">
          {report.timeline.map((t, i) => (
            <li key={i} className="flex gap-5">
              <span className="w-12 shrink-0 font-mono text-xs leading-5 tabular-nums text-ink-2">
                {formatClock(t.t)}
              </span>
              {t.event}
            </li>
          ))}
        </ol>
      </Section>

      <Section id="uncertainty" title="Uncertainty">
        <ul className="list-disc space-y-1.5 pl-5 text-sm">
          {report.uncertainty.map((u, i) => (
            <li key={i}>{u}</li>
          ))}
        </ul>
      </Section>

      <Section id="procedures" title="Reference procedures to consult">
        {report.references.length === 0 ? (
          <p className="text-sm text-ink-2">None.</p>
        ) : (
          <ul className="space-y-3">
            {report.references.map((r) => (
              <li key={r.evidenceId} className="rounded-lg border border-edge p-4 text-sm">
                <strong>{r.title}</strong>{" "}
                <span className="text-ink-2">({r.source})</span>
                <p className="mt-2 border-l-2 border-edge pl-3 text-ink-2">{r.excerpt}</p>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section id="evidence" title="Evidence" aside="Click an ID chip above to jump to its row.">
        <div className="overflow-x-auto rounded-lg border border-edge">
          <table className="w-full text-left text-sm">
            <thead className="bg-grid/60 text-xs text-ink-2">
              <tr>
                <th className="px-3 py-2 font-medium">ID</th>
                <th className="px-3 py-2 font-medium">Item</th>
                <th className="px-3 py-2 text-right font-medium">Value</th>
                <th className="px-3 py-2 font-medium">Basis (formula)</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((e, i) => (
                <tr
                  key={e.id}
                  id={`ev-${e.id}`}
                  className={`scroll-mt-24 border-t border-edge target:bg-accent-bg ${
                    !showAll && i >= PREVIEW_ROWS ? "evidence-preview-hidden" : ""
                  }`}
                >
                  <td className="px-3 py-2 font-mono text-xs">{e.id}</td>
                  <td className="px-3 py-2">{e.label}</td>
                  <td className="px-3 py-2 text-right font-mono text-xs tabular-nums">
                    {formatValue(e.value, e.unit) || "–"}
                  </td>
                  <td className="px-3 py-2 font-mono text-xs text-ink-2">{e.formula ?? ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 flex items-center gap-3 text-xs text-ink-2">
          {showAll || report.evidence.length <= PREVIEW_ROWS
            ? `Showing all ${report.evidence.length} rows.`
            : `Showing ${PREVIEW_ROWS} of ${report.evidence.length} rows.`}
          {report.evidence.length > PREVIEW_ROWS && (
            <button
              type="button"
              onClick={() => setShowAll(!showAll)}
              className="no-print text-accent underline"
            >
              {showAll ? "Show fewer" : "Show all"}
            </button>
          )}
        </p>
      </Section>
    </article>
  );
}
