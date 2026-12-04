import { z } from "zod";
import { evidenceIdSchema } from "./evidence";

export const causeIdSchema = z.enum([
  "cooling_pump_degradation",
  "jacket_fouling",
  "feed_surge",
]);

export type CauseId = z.infer<typeof causeIdSchema>;

/** A number quoted in a claim, so the verifier can compare it without parsing prose. */
export const citedValueSchema = z.strictObject({
  evidenceId: evidenceIdSchema,
  value: z.number(),
});

/**
 * `evidenceIds` may be empty on purpose: the schema accepts the claim so that
 * the Verification Agent can reject it and the rejection shows up in the trace.
 */
export const claimSchema = z.strictObject({
  id: z.string().min(1),
  kind: z.enum(["observation", "cause", "action"]),
  text: z.string().min(1),
  evidenceIds: z.array(evidenceIdSchema),
  confidence: z.number().min(0).max(1),
  citedValues: z.array(citedValueSchema).default([]),
  causeId: causeIdSchema.optional(),
});

export type Claim = z.infer<typeof claimSchema>;

export const rejectionReasonSchema = z.strictObject({
  rule: z.enum([
    "missing_evidence",
    "unknown_evidence",
    "value_mismatch",
    "unsupported_action",
    "contradicted_by_evidence",
    "text_not_supported",
  ]),
  detail: z.string().min(1),
});

export const rejectedClaimSchema = z.strictObject({
  claim: claimSchema,
  reasons: z.array(rejectionReasonSchema).min(1),
  /** 1 = first pass, 2 = the single retry. */
  attempt: z.union([z.literal(1), z.literal(2)]),
});

export type RejectedClaim = z.infer<typeof rejectedClaimSchema>;
