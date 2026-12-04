import { z } from "zod";
import { agentResultSchema } from "./agent";
import { alertSchema } from "./alert";
import { causeIdSchema, claimSchema, rejectedClaimSchema } from "./claim";
import { evidenceIdSchema, evidenceSchema } from "./evidence";
import { referenceSchema, riskFlagSchema } from "./outputs";

export const REPORT_DISCLAIMER =
  "Decision support on simulated, synthetic data. PlantGuard does not control equipment.";

export const timelineEntrySchema = z.strictObject({
  t: z.number().nonnegative(),
  event: z.string().min(1),
  evidenceIds: z.array(evidenceIdSchema),
});

export const rankedCauseSchema = z.strictObject({
  causeId: causeIdSchema,
  /** Deterministic fault-signature score. */
  score: z.number().min(0).max(1),
  claims: z.array(claimSchema),
});

export const incidentReportSchema = z
  .strictObject({
    id: z.string().min(1),
    createdAt: z.iso.datetime(),
    degraded: z.boolean(),
    /** The readings the investigation used, in simulated seconds. */
    window: z
      .strictObject({ fromT: z.number().nonnegative(), toT: z.number().nonnegative() })
      .refine((window) => window.toT >= window.fromT, {
        path: ["toT"],
        message: "Window end must not precede its start.",
      }),
    disclaimer: z.literal(REPORT_DISCLAIMER),
    timeline: z.array(timelineEntrySchema),
    alerts: z.array(alertSchema),
    /** Accepted claims that are not tied to one cause. */
    observations: z.array(claimSchema),
    evidence: z.array(evidenceSchema),
    rankedCauses: z.array(rankedCauseSchema),
    rejectedClaims: z.array(rejectedClaimSchema),
    uncertainty: z.array(z.string()),
    riskFlags: z.array(riskFlagSchema),
    references: z.array(referenceSchema),
    trace: z.array(agentResultSchema),
  })
  .superRefine((report, ctx) => {
    // An accepted claim in a report must be traceable to evidence in that report.
    const known = new Set(report.evidence.map((e) => e.id));
    const accepted = [
      ...report.observations,
      ...report.rankedCauses.flatMap((cause) => cause.claims),
    ];
    for (const claim of accepted) {
      const path = ["claims", claim.id, "evidenceIds"];
      if (claim.evidenceIds.length === 0) {
        ctx.addIssue({ code: "custom", path, message: `Claim ${claim.id} has no evidence` });
      }
      for (const id of claim.evidenceIds) {
        if (!known.has(id)) {
          ctx.addIssue({ code: "custom", path, message: `Unknown evidence ID ${id}` });
        }
      }
    }
  });

export type IncidentReport = z.infer<typeof incidentReportSchema>;
