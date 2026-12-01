import { z } from "zod";
import { alertSchema } from "./alert";
import { evidenceIdSchema, evidenceSchema } from "./evidence";

export const monitoringOutputSchema = z.strictObject({
  alerts: z.array(alertSchema),
  evidence: z.array(evidenceSchema),
});

export type MonitoringOutput = z.infer<typeof monitoringOutputSchema>;

const flowStateSchema = z.enum(["reduced", "normal", "increased"]);

/** Qualitative findings that fault-signature scoring works from. */
export const plantStateSchema = z.strictObject({
  coolantFlow: flowStateSchema,
  feedFlow: flowStateSchema,
  /** `unknown` when UA cannot be inferred from the readings. */
  heatTransfer: z.enum(["normal", "degraded", "unknown"]),
  heatBalance: z.enum(["heating", "balanced", "cooling"]),
  pressureMatchesTemperature: z.boolean(),
});

export type PlantState = z.infer<typeof plantStateSchema>;

export const relationshipSchema = z.strictObject({
  id: z.string().min(1),
  statement: z.string().min(1),
  evidenceIds: z.array(evidenceIdSchema).min(1),
});

export type Relationship = z.infer<typeof relationshipSchema>;

export const engineeringOutputSchema = z.strictObject({
  state: plantStateSchema,
  relationships: z.array(relationshipSchema),
  evidence: z.array(evidenceSchema),
});

export type EngineeringOutput = z.infer<typeof engineeringOutputSchema>;
