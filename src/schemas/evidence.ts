import { z } from "zod";

export const evidenceIdSchema = z.string().min(1);

/** Anything a claim is allowed to cite. */
export const evidenceSchema = z.strictObject({
  id: evidenceIdSchema,
  kind: z.enum(["reading", "alert", "calculation", "reference"]),
  label: z.string().min(1),
  /** Absent for reference chunks, which carry text rather than a number. */
  value: z.number().optional(),
  unit: z.string().optional(),
  /** Simulated time in seconds. */
  t: z.number().nonnegative().optional(),
  /** Human-readable formula, for calculations. */
  formula: z.string().optional(),
  /** Evidence this item was derived from. */
  inputIds: z.array(evidenceIdSchema).default([]),
});

export type Evidence = z.infer<typeof evidenceSchema>;
