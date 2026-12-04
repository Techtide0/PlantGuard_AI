/** Deterministic fault-signature scoring. The ranking exists before any LLM sees the data. */
import type { CauseId } from "@/schemas/claim";
import type { EngineeringOutput, Hypothesis, PlantState } from "@/schemas/outputs";
import { readingEvidenceId as reading } from "./window";

interface Check {
  holds: (s: PlantState) => boolean;
  /** Statements carry no numbers; claims quote numbers from evidence. */
  met: string;
  unmet: string;
  evidenceIds: string[];
}

const coolantEvidence = [reading("coolantFlowLMin"), "calc.coolantFlowChange"];
const feedEvidence = [reading("feedFlowLMin"), "calc.feedFlowChange"];
const uaEvidence = ["calc.ua", "calc.uaClean", "calc.uaLoss"];

const coolantNormal: Check = {
  holds: (s) => s.coolantFlow === "normal",
  met: "Coolant flow is normal.",
  unmet: "Coolant flow is not normal.",
  evidenceIds: coolantEvidence,
};
const feedNormal: Check = {
  holds: (s) => s.feedFlow === "normal",
  met: "Feed flow is normal.",
  unmet: "Feed flow is not normal.",
  evidenceIds: feedEvidence,
};
const jacketHealthy: Check = {
  holds: (s) => s.heatTransfer === "normal",
  met: "Heat transfer matches a clean jacket at this coolant flow.",
  unmet: "Heat transfer is not confirmed to match a clean jacket.",
  evidenceIds: uaEvidence,
};

/** `primary` must hold for a cause to be plausible; `support` refines the score. */
export const SIGNATURES: Record<CauseId, { label: string; primary: Check; support: Check[] }> = {
  cooling_pump_degradation: {
    label: "cooling pump degradation",
    primary: {
      holds: (s) => s.coolantFlow === "reduced",
      met: "Coolant flow is reduced.",
      unmet: "Coolant flow is not reduced.",
      evidenceIds: coolantEvidence,
    },
    support: [jacketHealthy, feedNormal],
  },
  jacket_fouling: {
    label: "jacket fouling",
    primary: {
      holds: (s) => s.heatTransfer === "degraded",
      met: "Heat transfer is below a clean jacket at this coolant flow.",
      unmet: "Heat transfer is not confirmed to be below a clean jacket at this coolant flow.",
      evidenceIds: uaEvidence,
    },
    support: [coolantNormal, feedNormal],
  },
  feed_surge: {
    label: "a feed surge",
    primary: {
      holds: (s) => s.feedFlow === "increased",
      met: "Feed flow is increased.",
      unmet: "Feed flow is not increased.",
      evidenceIds: feedEvidence,
    },
    support: [coolantNormal, jacketHealthy],
  },
};

/**
 * Primary check met: 0.7 plus up to 0.3 from support.
 * Primary check unmet: at most 0.2, so the cause can never look plausible.
 */
export function scoreHypotheses({ state, evidence }: EngineeringOutput): Hypothesis[] {
  const known = new Set(evidence.map((e) => e.id));
  return (Object.keys(SIGNATURES) as CauseId[])
    .map((causeId) => {
      const { label, primary, support } = SIGNATURES[causeId];
      const supportShare = support.filter((c) => c.holds(state)).length / support.length;
      const score = primary.holds(state) ? 0.7 + 0.3 * supportShare : 0.2 * supportShare;
      const describe = (met: boolean) =>
        [primary, ...support]
          .filter((c) => c.holds(state) === met)
          .map((c) => ({
            statement: met ? c.met : c.unmet,
            evidenceIds: c.evidenceIds.filter((id) => known.has(id)),
          }));
      return {
        causeId,
        label,
        score: Math.round(score * 100) / 100,
        supporting: describe(true),
        contradicting: describe(false),
      };
    })
    .sort((a, b) => b.score - a.score);
}
