import { z } from "zod";
import { evidenceIdSchema } from "./evidence";
import { readingVariableSchema } from "./reading";

export const alertSchema = z.strictObject({
  id: z.string().min(1),
  variable: readingVariableSchema,
  severity: z.enum(["warning", "critical"]),
  direction: z.enum(["high", "low"]),
  value: z.number(),
  /** The configured normal band that was breached. */
  limit: z.strictObject({ low: z.number(), high: z.number() }),
  /** Distance outside the band, in the variable's unit. */
  deviation: z.number().nonnegative(),
  trend: z.enum(["rising", "falling", "steady"]),
  trendPerMin: z.number(),
  /** Simulated time (s) the breach started. */
  startedAt: z.number().nonnegative(),
  evidenceIds: z.array(evidenceIdSchema).min(1),
});

export type Alert = z.infer<typeof alertSchema>;
