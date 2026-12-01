import { z } from "zod";

/**
 * One sample of the plant's sensors. Everything the agents know about the plant
 * comes from these values plus the plant config, never from the injected fault.
 */
export const readingSchema = z.strictObject({
  /** Simulated time since the start of the run, in seconds. */
  t: z.number().nonnegative(),
  reactorTempC: z.number(),
  pressureBar: z.number().nonnegative(),
  feedFlowLMin: z.number().nonnegative(),
  feedTempC: z.number(),
  coolantFlowLMin: z.number().nonnegative(),
  coolantInTempC: z.number(),
  coolantOutTempC: z.number(),
  /** Reactant concentration in the reactor (synthetic online analyser). */
  concentrationMolL: z.number().nonnegative(),
});

export type Reading = z.infer<typeof readingSchema>;

export const readingVariableSchema = readingSchema.keyof().exclude(["t"]);

export type ReadingVariable = z.infer<typeof readingVariableSchema>;
