import { z } from "zod";

export const agentNameSchema = z.enum([
  "monitoring",
  "engineering",
  "diagnosis",
  "knowledge",
  "verification",
]);

export type AgentName = z.infer<typeof agentNameSchema>;

/** `degraded` means the LLM was unavailable and deterministic output was used. */
export const agentStatusSchema = z.enum(["ok", "degraded", "failed"]);

/** One trace entry: what an agent received, produced, and how long it took. */
export const agentResultSchema = z.strictObject({
  agent: agentNameSchema,
  status: agentStatusSchema,
  attempt: z.union([z.literal(1), z.literal(2)]),
  startedAt: z.iso.datetime(),
  durationMs: z.number().nonnegative(),
  input: z.unknown(),
  /** Each agent validates this against its own output schema. */
  output: z.unknown(),
  /** Why the agent is degraded or failed. */
  note: z.string().optional(),
});

export type AgentResult = z.infer<typeof agentResultSchema>;
