import type { IncidentReport } from "@/schemas/report";

export const formatClock = (seconds: number) => {
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
};

export const formatValue = (value: number | undefined, unit?: string) =>
  value === undefined ? "" : `${Number(value.toPrecision(5))}${unit ? ` ${unit}` : ""}`;

const cell = (text: string) => text.replace(/\|/g, "\\|").replace(/\n/g, " ");

const labelOf = (id: string): string => id;

/** A readable, downloadable copy of the incident report. */
export function reportToMarkdown(report: IncidentReport): string {
  const out: string[] = [];
  const add = (...lines: string[]) => out.push(...lines);

  add("# PlantGuard incident report", "", `Generated ${report.createdAt}. Report ${report.id}.`);
  if (report.degraded) {
    add("", "> **Degraded mode:** at least one agent fell back to deterministic output. See the trace.");
  }
  add("", `> ${report.disclaimer}`);

  add("", "## Risk flags");
  add(...(report.riskFlags.length ? report.riskFlags.map((f) => `- **${f.level}:** ${f.message}`) : ["None."]));

  add("", "## Timeline");
  add(...report.timeline.map((t) => `- ${formatClock(t.t)} ${t.event}`));

  add("", "## Ranked causes");
  report.rankedCauses.forEach((cause, i) => {
    const status = cause.score >= 0.7 ? "" : " (ruled out)";
    add("", `### ${i + 1}. ${cause.causeId.replace(/_/g, " ")}, score ${cause.score}${status}`);
    if (cause.claims.length === 0) add("No accepted claims.");
    for (const c of cause.claims) {
      add(`- [${c.kind}] ${c.text} (confidence ${c.confidence}; evidence: ${c.evidenceIds.map(labelOf).join(", ")})`);
    }
  });
  if (report.observations.length > 0) {
    add("", "## Other observations", ...report.observations.map((c) => `- ${c.text} (evidence: ${c.evidenceIds.join(", ")})`));
  }

  add("", "## Rejected claims");
  if (report.rejectedClaims.length === 0) add("None.");
  for (const r of report.rejectedClaims) {
    add(`- Attempt ${r.attempt}: "${r.claim.text}"`);
    for (const reason of r.reasons) add(`  - ${reason.rule}: ${reason.detail}`);
  }

  add("", "## Uncertainty", ...report.uncertainty.map((u) => `- ${u}`));

  add("", "## Reference procedures to consult");
  add(...(report.references.length ? report.references.map((r) => `- **${r.title}** (${r.source}): ${r.excerpt}`) : ["None."]));

  add("", "## Evidence", "", "| ID | Item | Value | Basis |", "|---|---|---|---|");
  for (const e of report.evidence) {
    add(`| ${cell(e.id)} | ${cell(e.label)} | ${cell(formatValue(e.value, e.unit))} | ${cell(e.formula ?? "")} |`);
  }

  add("", "## Agent trace", "", "| Agent | Attempt | Status | Duration | Note |", "|---|---|---|---|---|");
  for (const t of report.trace) {
    add(`| ${t.agent} | ${t.attempt} | ${t.status} | ${Math.round(t.durationMs)} ms | ${cell(t.note ?? "")} |`);
  }
  return out.join("\n") + "\n";
}
