import { z } from "zod";
import { alertSchema } from "./alert";
import { causeIdSchema, claimSchema, rejectedClaimSchema } from "./claim";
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

const signatureCheckSchema = z.strictObject({
  statement: z.string().min(1),
  evidenceIds: z.array(evidenceIdSchema),
});

export const hypothesisSchema = z.strictObject({
  causeId: causeIdSchema,
  label: z.string().min(1),
  /** Deterministic fault-signature score. */
  score: z.number().min(0).max(1),
  supporting: z.array(signatureCheckSchema),
  contradicting: z.array(signatureCheckSchema),
});

export type Hypothesis = z.infer<typeof hypothesisSchema>;

export const referenceSchema = z.strictObject({
  evidenceId: evidenceIdSchema,
  title: z.string().min(1),
  excerpt: z.string().min(1),
  source: z.string().min(1),
  causeIds: z.array(causeIdSchema),
  /** The only actions a claim may recommend, quoted word for word. */
  actions: z.array(z.string().min(1)),
});

export type Reference = z.infer<typeof referenceSchema>;

export const knowledgeOutputSchema = z.strictObject({
  references: z.array(referenceSchema),
  evidence: z.array(evidenceSchema),
});

export type KnowledgeOutput = z.infer<typeof knowledgeOutputSchema>;

export const diagnosisOutputSchema = z.strictObject({
  claims: z.array(claimSchema),
});

export type DiagnosisOutput = z.infer<typeof diagnosisOutputSchema>;

export const riskFlagSchema = z.strictObject({
  level: z.enum(["info", "warning", "critical"]),
  message: z.string().min(1),
  evidenceIds: z.array(evidenceIdSchema),
});

export type RiskFlag = z.infer<typeof riskFlagSchema>;

export const verificationOutputSchema = z.strictObject({
  accepted: z.array(claimSchema),
  rejected: z.array(rejectedClaimSchema),
  uncertainty: z.array(z.string()),
  riskFlags: z.array(riskFlagSchema),
});

export type VerificationOutput = z.infer<typeof verificationOutputSchema>;
