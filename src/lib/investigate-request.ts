import { z } from "zod";
import { readingSchema } from "@/schemas/reading";

/** Readings sent for an investigation: the most recent window of the run. */
export const INVESTIGATION_WINDOW = 90;
const MAX_READINGS = 200;

export const investigateRequestSchema = z.strictObject({
  readings: z.array(readingSchema).min(1).max(MAX_READINGS),
});
