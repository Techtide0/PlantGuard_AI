/**
 * Sequences the agents:
 * monitoring → engineering → (scoring) → knowledge → diagnosis → verification,
 * then at most one diagnosis retry for rejected claims.
 */
import { runRuleDiagnosis, type Diagnoser, type DiagnosisInput } from "@/agents/diagnosis";
import { runEngineering } from "@/agents/engineering";
import { runKnowledge } from "@/agents/knowledge";
import { runMonitoring } from "@/agents/monitoring";
import { applyReview, runVerification } from "@/agents/verification";
import type { Reviewer } from "@/llm/review";
import { PLANT_CONFIG } from "@/engineering/plant-config";
import { scoreHypotheses } from "@/engineering/scoring";
import type { AgentResult } from "@/schemas/agent";
import type { Claim } from "@/schemas/claim";
import {
  diagnosisOutputSchema,
  engineeringOutputSchema,
  knowledgeOutputSchema,
  monitoringOutputSchema,
  verificationOutputSchema,
} from "@/schemas/outputs";
import type { Reading } from "@/schemas/reading";
import { incidentReportSchema, REPORT_DISCLAIMER, type IncidentReport } from "@/schemas/report";
import { createTracer } from "./run-step";

export interface InvestigateOptions {
  /** The language-model diagnoser. Without one, the rules run and are marked degraded. */
  diagnose?: Diagnoser;
  /** The language-model review of claims the rules accepted. Optional. */
  review?: Reviewer;
  /** Why no model is in use, shown in the trace. Defaults to "none configured". */
  noModelNote?: string;
  timeoutMs?: number;
  /** Called as each agent finishes, for live progress. */
  onTrace?: (result: AgentResult) => void;
}

export async function investigate(
  readings: Reading[],
  { diagnose, review, noModelNote, timeoutMs = 20_000, onTrace }: InvestigateOptions = {},
): Promise<IncidentReport> {
  if (readings.length === 0) throw new Error("An investigation needs at least one reading");
  const windowReadings = readings.map((reading) => ({ ...reading }));

  const tracer = createTracer(timeoutMs, onTrace);
  const windowSummary = {
    readings: windowReadings.length,
    fromT: windowReadings[0].t,
    toT: windowReadings[windowReadings.length - 1].t,
  };

  const monitoring = await tracer.run({
    agent: "monitoring",
    attempt: 1,
    input: windowSummary,
    schema: monitoringOutputSchema,
    run: () => runMonitoring(windowReadings),
  });
  const engineering = await tracer.run({
    agent: "engineering",
    attempt: 1,
    input: windowSummary,
    schema: engineeringOutputSchema,
    run: () => runEngineering(windowReadings),
  });

  const hypotheses = scoreHypotheses(engineering);
  const plausible = hypotheses.filter(
    (h) => h.score >= PLANT_CONFIG.analysis.plausibleScore,
  );
  // With no plausible cause, fetch everything so the diagnoser can still consult it.
  const candidates = (plausible.length > 0 ? plausible : hypotheses).map((h) => h.causeId);
  const knowledge = await tracer.run({
    agent: "knowledge",
    attempt: 1,
    input: { candidates },
    schema: knowledgeOutputSchema,
    run: () => runKnowledge(candidates),
  });

  const evidence = [
    ...new Map(
      [...monitoring.evidence, ...engineering.evidence, ...knowledge.evidence].map((e) => [
        e.id,
        e,
      ]),
    ).values(),
  ];
  const diagnosisInput: DiagnosisInput = {
    alerts: monitoring.alerts,
    engineering,
    hypotheses,
    knowledge,
    evidence,
  };

  const runDiagnosis = (input: DiagnosisInput, attempt: 1 | 2) =>
    tracer.run({
      agent: "diagnosis",
      attempt,
      input: { hypotheses, alerts: input.alerts, feedback: input.feedback ?? [] },
      schema: diagnosisOutputSchema,
      run: (signal) => (diagnose ? diagnose(input, signal) : runRuleDiagnosis(input)),
      fallback: diagnose ? () => runRuleDiagnosis({ ...input, feedback: undefined }) : undefined,
      degradedNote: diagnose
        ? undefined
        : (noModelNote ?? "No language model configured; rule-based diagnosis used."),
    });

  const verify = (claims: Claim[], attempt: 1 | 2) => {
    const byRules = runVerification(windowReadings, claims, attempt);
    return tracer.run({
      agent: "verification",
      attempt,
      input: { claims },
      schema: verificationOutputSchema,
      run: async (signal) =>
        review
          ? applyReview(
              byRules,
              await review(byRules.accepted, { evidence, hypotheses }, signal),
              attempt,
            )
          : byRules,
      // If the model review fails, the rules' verdict stands.
      fallback: review ? () => byRules : undefined,
    });
  };

  const first = await verify((await runDiagnosis(diagnosisInput, 1)).claims, 1);
  const accepted = [...first.accepted];
  const rejected = [...first.rejected];

  if (first.rejected.length > 0) {
    const retry = await runDiagnosis({ ...diagnosisInput, feedback: first.rejected }, 2);
    // Accepted claims stand; the retry can only add to them.
    const seen = new Set(accepted.map((c) => c.text));
    const second = await verify(
      retry.claims.filter((c) => !seen.has(c.text)),
      2,
    );
    accepted.push(...second.accepted);
    rejected.push(...second.rejected);
  }

  const now = windowReadings[windowReadings.length - 1].t;
  return incidentReportSchema.parse({
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
    degraded: tracer.trace.some((r) => r.status !== "ok"),
    window: { fromT: windowSummary.fromT, toT: now },
    disclaimer: REPORT_DISCLAIMER,
    timeline: [
      ...monitoring.alerts.map((a) => ({
        t: a.startedAt,
        event: `${evidence.find((e) => e.id === a.id)!.label} began`,
        evidenceIds: a.evidenceIds,
      })),
      { t: now, event: "Investigation run", evidenceIds: [] },
    ],
    alerts: monitoring.alerts,
    observations: accepted.filter((c) => !c.causeId),
    evidence,
    rankedCauses: hypotheses.map((h) => ({
      causeId: h.causeId,
      score: h.score,
      claims: accepted.filter((c) => c.causeId === h.causeId),
    })),
    rejectedClaims: rejected,
    uncertainty: first.uncertainty,
    riskFlags: first.riskFlags,
    references: knowledge.references,
    trace: tracer.trace,
  });
}
