/**
 * Diagnosis Agent contract, plus the rule-based implementation used when no
 * language model is available.
 */
import { PLANT_CONFIG } from "@/engineering/plant-config";
import type { Alert } from "@/schemas/alert";
import type { Claim, RejectedClaim } from "@/schemas/claim";
import type { Evidence } from "@/schemas/evidence";
import type {
  DiagnosisOutput,
  EngineeringOutput,
  Hypothesis,
  KnowledgeOutput,
} from "@/schemas/outputs";

export interface DiagnosisInput {
  alerts: Alert[];
  engineering: EngineeringOutput;
  hypotheses: Hypothesis[];
  knowledge: KnowledgeOutput;
  /** Every citable item, from all earlier agents. */
  evidence: Evidence[];
  /** Present on the retry: the claims the verifier rejected, to be revised. */
  feedback?: RejectedClaim[];
}

export type Diagnoser = (
  input: DiagnosisInput,
  signal: AbortSignal,
) => Promise<DiagnosisOutput>;

export function runRuleDiagnosis({
  hypotheses,
  knowledge,
  evidence,
  feedback,
}: DiagnosisInput): DiagnosisOutput {
  // Rules have nothing different to say the second time.
  if (feedback) return { claims: [] };

  const byId = new Map(evidence.map((e) => [e.id, e]));
  const claims: Claim[] = [];
  const recommended = new Set<string>();

  for (const h of hypotheses) {
    if (h.score < PLANT_CONFIG.analysis.plausibleScore) continue;

    h.supporting.forEach((check, i) => {
      // Quote the most derived value the check relies on.
      const quoted = check.evidenceIds
        .map((id) => byId.get(id))
        .findLast((e) => e?.value !== undefined);
      if (!quoted) return;
      claims.push({
        id: `obs.${h.causeId}.${i}`,
        kind: "observation",
        causeId: h.causeId,
        text: `${check.statement} ${quoted.label}: ${quoted.value!.toFixed(1)} ${quoted.unit}.`,
        evidenceIds: check.evidenceIds,
        citedValues: [{ evidenceId: quoted.id, value: quoted.value! }],
        confidence: h.score,
      });
    });

    claims.push({
      id: `cause.${h.causeId}`,
      kind: "cause",
      causeId: h.causeId,
      text: `The evidence matches the signature of ${h.label}.`,
      evidenceIds: [...new Set(h.supporting.flatMap((c) => c.evidenceIds))],
      citedValues: [],
      confidence: h.score,
    });

    for (const reference of knowledge.references) {
      if (!reference.causeIds.includes(h.causeId)) continue;
      reference.actions.forEach((action, i) => {
        if (recommended.has(action)) return;
        recommended.add(action);
        claims.push({
          id: `action.${reference.evidenceId}.${i}`,
          kind: "action",
          causeId: h.causeId,
          text: action,
          evidenceIds: [reference.evidenceId],
          citedValues: [],
          confidence: h.score,
        });
      });
    }
  }
  return { claims };
}
