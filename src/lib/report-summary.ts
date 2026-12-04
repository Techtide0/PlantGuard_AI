/** Numbers and sentences the report headings are built from. */
import { PLANT_CONFIG } from "@/engineering/plant-config";
import type { AgentResult } from "@/schemas/agent";
import type { IncidentReport } from "@/schemas/report";
import { AGENT_LABELS, CAUSE_LABELS } from "./labels";
import { formatClock } from "./report-markdown";

function describeFallback(step: AgentResult): string {
  const label = AGENT_LABELS[step.agent];
  const what =
    step.agent === "diagnosis"
      ? "fell back to rule-based reasoning"
      : step.agent === "verification"
        ? "skipped the model review"
        : "used deterministic output";
  const note = step.note ?? "";
  const http = note.match(/HTTP (\d{3})/);
  const why = http
    ? ` after Gemini returned HTTP ${http[1]}`
    : /Timed out/i.test(note)
      ? " after the model timed out"
      : /request limit/i.test(note)
        ? " because the model request limit was reached"
        : /No language model/i.test(note)
          ? " because no language model is configured"
          : "";
  return `The ${label} agent ${what}${why}.`;
}

export function summarizeReport(report: IncidentReport) {
  const top = report.rankedCauses[0];
  const topIsPlausible = !!top && top.score >= PLANT_CONFIG.analysis.plausibleScore;

  const critical = report.riskFlags.filter((f) => f.level === "critical").length;
  const warning = report.riskFlags.filter((f) => f.level === "warning").length;

  const verified =
    report.observations.length + report.rankedCauses.reduce((n, c) => n + c.claims.length, 0);
  const rejected = report.rejectedClaims.length;
  const rejectedAfterRetry = report.rejectedClaims.filter((r) => r.attempt === 2).length;
  const retried = report.trace.some((t) => t.attempt === 2);

  const degradedSteps = report.trace.filter((t) => t.status !== "ok");
  const sentences = [...new Set(degradedSteps.map(describeFallback))];
  const reviewSkipped = degradedSteps.some((s) => s.agent === "verification");
  const degradedText = `${sentences.join(" ")} ${
    reviewSkipped
      ? "Claims passed the rule checks but not the model review."
      : "Every claim below was still verified."
  }`.trim();

  return {
    shortId: `RPT-${report.id.replace(/-/g, "").slice(0, 4).toUpperCase()}`,
    simTime: formatClock(report.window.toT),
    window: `${formatClock(report.window.fromT)}–${formatClock(report.window.toT)}`,
    topCause: topIsPlausible ? CAUSE_LABELS[top.causeId] : "No fault signature matched",
    topScore: top?.score ?? 0,
    topIsPlausible,
    critical,
    warning,
    verified,
    // Claims still unverified after the one retry count against the total.
    verifiedOf: verified + rejectedAfterRetry,
    rejected,
    rejectedAfterRetry,
    retried,
    rejectedCaption:
      rejected === 0 || !retried
        ? "Rejected"
        : rejectedAfterRetry === 0
          ? "Rejected, then fixed on retry"
          : "Rejected, some remain after retry",
    topRisk: report.riskFlags[0],
    degradedText,
  };
}
