/**
 * Verification Agent, rule layer. It recomputes every value from the raw
 * readings and trusts nothing the Diagnosis Agent says about them.
 */
import { PLANT_CONFIG } from "@/engineering/plant-config";
import { scoreHypotheses } from "@/engineering/scoring";
import { LIBRARY } from "@/knowledge/library";
import type { Claim, RejectedClaim } from "@/schemas/claim";
import type { Evidence } from "@/schemas/evidence";
import type { Hypothesis, RiskFlag, VerificationOutput } from "@/schemas/outputs";
import type { Reading } from "@/schemas/reading";
import type { Verdict } from "@/llm/review";
import { runEngineering } from "./engineering";
import { runKnowledge, toReference } from "./knowledge";
import { runMonitoring } from "./monitoring";

const { plausibleScore, valueTolerance } = PLANT_CONFIG.analysis;

type Reason = RejectedClaim["reasons"][number];

/** Numbers written in prose, ignoring digits that are part of a name such as "T2". */
export function numbersIn(text: string): { value: number; decimals: number }[] {
  const joined = text.replace(/(?<=\d),(?=\d{3})/g, "");
  return [...joined.matchAll(/(?<![A-Za-z_\d.])\d+(?:\.(\d+))?(?:[eE]([+-]?\d+))?/g)].map(
    (m) => {
      const exponent = Number(m[2] ?? 0);
      return {
        value: Number.isFinite(exponent) && Math.abs(exponent) <= 308 ? Number(m[0]) : Number.NaN,
        decimals: (m[1]?.length ?? 0) - exponent,
      };
    },
  );
}

/** Equal within the rounding shown, or within the relative tolerance. */
function matches(quoted: number, actual: number, decimals: number): boolean {
  const allowed = Math.max(0.5 * 10 ** -decimals, valueTolerance * Math.abs(actual));
  return Math.abs(quoted - actual) <= allowed + 1e-9;
}

function check(
  claim: Claim,
  truth: Map<string, Evidence>,
  hypotheses: Hypothesis[],
): Reason[] {
  const reasons: Reason[] = [];
  const reject = (rule: Reason["rule"], detail: string) => reasons.push({ rule, detail });

  if (claim.evidenceIds.length === 0) reject("missing_evidence", "No evidence ID is cited.");
  const unknown = claim.evidenceIds.filter((id) => !truth.has(id));
  if (unknown.length > 0) {
    reject("unknown_evidence", `Evidence does not exist: ${unknown.join(", ")}.`);
  }
  const cited = claim.evidenceIds.flatMap((id) => truth.get(id) ?? []);

  for (const { evidenceId, value } of claim.citedValues) {
    const actual = cited.find((e) => e.id === evidenceId)?.value;
    if (actual === undefined) {
      reject("value_mismatch", `${evidenceId} is not a cited item with a value.`);
    } else if (!matches(value, actual, 2)) {
      reject(
        "value_mismatch",
        `${evidenceId} was quoted as ${value} but recomputes to ${actual.toFixed(2)}.`,
      );
    }
  }

  // Action text is checked word for word below, so its numbers are not re-checked.
  if (claim.kind !== "action") {
    for (const n of numbersIn(claim.text)) {
      // Signs are often written as words ("fell by"), so compare magnitudes.
      const found = cited.some(
        (e) => e.value !== undefined && matches(n.value, Math.abs(e.value), n.decimals),
      );
      if (!found) {
        reject("value_mismatch", `The number ${n.value} matches no cited evidence value.`);
      }
    }
  }

  const hypothesis = hypotheses.find((h) => h.causeId === claim.causeId);
  if (claim.kind === "cause" && !hypothesis) {
    reject("contradicted_by_evidence", "The claim does not name a known cause.");
  }
  if (claim.kind !== "observation" && hypothesis && hypothesis.score < plausibleScore) {
    const why = hypothesis.contradicting.map((c) => c.statement).join(" ");
    reject("contradicted_by_evidence", `${hypothesis.label} is ruled out. ${why}`);
  }

  if (claim.kind === "action") {
    const causeId = claim.causeId;
    if (!causeId) {
      reject("unsupported_action", "An action must name the cause it addresses.");
    } else if (
      !LIBRARY.map(toReference).some(
        (r) =>
          claim.evidenceIds.includes(r.evidenceId) &&
          r.actions.includes(claim.text) &&
          r.causeIds.includes(causeId),
      )
    ) {
      reject("unsupported_action", "No cited reference for this cause contains this action.");
    }
  }
  return reasons;
}

/** Moves claims the model review found unsupported from accepted to rejected. */
export function applyReview(
  result: VerificationOutput,
  verdicts: Verdict[],
  attempt: 1 | 2,
): VerificationOutput {
  const unsupported = new Map(verdicts.filter((v) => !v.supported).map((v) => [v.claimId, v]));
  if (unsupported.size === 0) return result;
  const accepted: Claim[] = [];
  const rejected = [...result.rejected];
  for (const claim of result.accepted) {
    const verdict = unsupported.get(claim.id);
    if (!verdict) accepted.push(claim);
    else {
      rejected.push({
        claim,
        attempt,
        reasons: [{ rule: "text_not_supported", detail: verdict.reason || "Not supported by the cited evidence." }],
      });
    }
  }
  return { ...result, accepted, rejected };
}

export function runVerification(
  readings: Reading[],
  claims: Claim[],
  attempt: 1 | 2,
): VerificationOutput {
  const monitoring = runMonitoring(readings);
  const engineering = runEngineering(readings);
  const hypotheses = scoreHypotheses(engineering);
  const plausible = hypotheses.filter((h) => h.score >= plausibleScore);
  const candidates = (plausible.length > 0 ? plausible : hypotheses).map((h) => h.causeId);
  const knowledge = runKnowledge(candidates);
  const truth = new Map(
    [...monitoring.evidence, ...engineering.evidence, ...knowledge.evidence].map((e) => [
      e.id,
      e,
    ]),
  );

  const accepted: Claim[] = [];
  const rejected: RejectedClaim[] = [];
  for (const claim of claims) {
    const reasons = check(claim, truth, hypotheses);
    if (reasons.length === 0) accepted.push(claim);
    else rejected.push({ claim, reasons, attempt });
  }

  const { state } = engineering;

  const uncertainty: string[] = [];
  if (plausible.length === 0) {
    uncertainty.push("No fault signature is matched. A cause outside the modelled faults, or one too early to detect, is possible.");
  }
  if (plausible.length > 1) {
    uncertainty.push("More than one fault signature is matched. Faults may be combined, and the ranking does not separate them.");
  }
  if (state.heatBalance !== "balanced") {
    uncertainty.push("The reactor is still changing, so values and ranking may shift.");
  }
  if (state.heatTransfer === "unknown") {
    uncertainty.push("Heat transfer cannot be inferred from the current readings.");
  }
  for (const h of hypotheses.filter((h) => h.score < plausibleScore)) {
    uncertainty.push(`Ruled out on current evidence: ${h.label}. ${h.contradicting[0]?.statement ?? ""}`.trim());
  }
  uncertainty.push("Only the modelled faults are considered. Sensor faults are not diagnosed.");

  const riskFlags: RiskFlag[] = monitoring.alerts.map((a) => ({
    level: a.severity,
    message: `${truth.get(a.id)!.label}, trend ${a.trend}.`,
    evidenceIds: a.evidenceIds,
  }));
  if (state.heatBalance === "heating") {
    riskFlags.push({
      level: monitoring.alerts.length > 0 ? "critical" : "warning",
      message: "Heat generation exceeds heat removal.",
      evidenceIds: ["calc.heatMargin", "calc.tempTrend"],
    });
  }
  if (state.heatTransfer === "degraded" && monitoring.alerts.length === 0) {
    riskFlags.push({
      level: "warning",
      message: "Heat transfer is degraded although no alarm band is breached yet.",
      evidenceIds: ["calc.uaLoss"],
    });
  }
  if (!state.pressureMatchesTemperature) {
    riskFlags.push({
      level: "warning",
      message: "Pressure and temperature disagree. Check the sensors.",
      evidenceIds: ["calc.pressureResidual"],
    });
  }

  return { accepted, rejected, uncertainty, riskFlags };
}
