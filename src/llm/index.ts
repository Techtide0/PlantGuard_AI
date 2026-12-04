import type { InvestigateOptions } from "@/orchestration/orchestrator";
import { createGeminiDiagnoser } from "./diagnosis";
import { geminiFromEnv } from "./gemini";
import { createGeminiReviewer } from "./review";

/** Model-backed agents for `investigate`, or nothing when no key is configured. */
export function llmAgentsFromEnv(): Pick<InvestigateOptions, "diagnose" | "review"> {
  const client = geminiFromEnv();
  if (!client) return {};
  return { diagnose: createGeminiDiagnoser(client), review: createGeminiReviewer(client) };
}
