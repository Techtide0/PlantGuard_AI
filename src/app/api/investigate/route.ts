import { historyFromEnv } from "@/lib/history/store";
import { investigateRequestSchema } from "@/lib/investigate-request";
import { modelBudget } from "@/lib/model-budget";
import { encodeEvent } from "@/lib/sse";
import { llmAgentsFromEnv } from "@/llm";
import { investigate } from "@/orchestration/orchestrator";
import type { IncidentReport } from "@/schemas/report";

// Four 12s step budgets leave 12s of the 60s route limit for tracing and delivery.
export const maxDuration = 60;
const STEP_TIMEOUT_MS = 12_000;
/** History is optional, so a slow database must not hold the report back for long. */
const SAVE_TIMEOUT_MS = 3_000;

async function saveToHistory(report: IncidentReport) {
  const history = historyFromEnv();
  if (!history) return;
  try {
    await Promise.race([
      history.save(report),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("timed out")), SAVE_TIMEOUT_MS),
      ),
    ]);
  } catch (error) {
    console.error("Saving the report to history failed:", error);
  }
}

export async function POST(request: Request) {
  const parsed = investigateRequestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: "Invalid readings" }, { status: 400 });
  }
  const { readings } = parsed.data;
  const encoder = new TextEncoder();

  // Model calls draw on a shared quota. Over budget, the investigation still
  // runs on rules alone and the report says so, rather than being refused.
  const llm = llmAgentsFromEnv();
  const visitor = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  modelBudget.prune();
  const grant = llm.diagnose ? modelBudget.acquire(visitor) : null;
  const useModel = grant?.granted === true;

  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: string, data: unknown) => {
        try {
          controller.enqueue(encoder.encode(encodeEvent(event, data)));
        } catch {
          // The client disconnected; the investigation finishes unobserved.
        }
      };
      try {
        const report = await investigate(readings, {
          ...(useModel ? llm : {}),
          noModelNote: llm.diagnose && !useModel
            ? "Model request limit reached; rule-based diagnosis used."
            : undefined,
          timeoutMs: STEP_TIMEOUT_MS,
          onTrace: (step) => send("trace", step),
        });
        // Saved first, so the dashboard's history list already includes this report.
        await saveToHistory(report);
        send("report", report);
      } catch (error) {
        console.error("Investigation failed:", error);
        send("error", {
          message: error instanceof Error ? error.message : "Investigation failed",
        });
      } finally {
        if (grant?.granted) grant.release();
        try {
          controller.close();
        } catch {
          // Already closed.
        }
      }
    },
  });

  return new Response(stream, {
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-store, no-transform",
      "x-accel-buffering": "no",
    },
  });
}
