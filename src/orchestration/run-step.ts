/** Runs one agent with a timeout, validates its output and records the trace entry. */
import type { z } from "zod";
import type { AgentName, AgentResult } from "@/schemas/agent";

export interface Step<T> {
  agent: AgentName;
  attempt: 1 | 2;
  /** What the trace shows the agent received. */
  input: unknown;
  schema: z.ZodType<T>;
  run: (signal: AbortSignal) => T | Promise<T>;
  /** Used if `run` fails; the step is then marked degraded. */
  fallback?: () => T;
  /** Marks a successful step degraded, with this reason. */
  degradedNote?: string;
}

export interface Tracer {
  trace: AgentResult[];
  run<T>(step: Step<T>): Promise<T>;
}

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

async function withTimeout<T>(
  run: (signal: AbortSignal) => T | Promise<T>,
  timeoutMs: number,
): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new Error(`Timed out after ${timeoutMs} ms`));
    }, timeoutMs);
  });
  try {
    return await Promise.race([run(controller.signal), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

export function createTracer(
  timeoutMs: number,
  onTrace?: (result: AgentResult) => void,
): Tracer {
  const trace: AgentResult[] = [];
  return {
    trace,
    async run<T>(step: Step<T>): Promise<T> {
      const startedAt = new Date().toISOString();
      const start = performance.now();
      const record = (status: AgentResult["status"], output: unknown, note?: string) => {
        const result: AgentResult = {
          agent: step.agent,
          attempt: step.attempt,
          status,
          startedAt,
          durationMs: performance.now() - start,
          input: step.input,
          output,
          ...(note ? { note } : {}),
        };
        trace.push(result);
        try {
          onTrace?.(result);
        } catch (error) {
          console.error("Trace callback failed:", error);
        }
      };

      try {
        const output = step.schema.parse(await withTimeout(step.run, timeoutMs));
        record(step.degradedNote ? "degraded" : "ok", output, step.degradedNote);
        return output;
      } catch (error) {
        if (!step.fallback) {
          record("failed", null, message(error));
          throw new Error(`${step.agent} agent failed: ${message(error)}`, { cause: error });
        }
        const output = step.schema.parse(step.fallback());
        record("degraded", output, `Fallback used. ${message(error)}`);
        return output;
      }
    },
  };
}
