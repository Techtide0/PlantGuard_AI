import { investigateRequestSchema } from "@/lib/investigate-request";
import { encodeEvent } from "@/lib/sse";
import { llmAgentsFromEnv } from "@/llm";
import { investigate } from "@/orchestration/orchestrator";

// Four 12s step budgets leave 12s of the 60s route limit for tracing and delivery.
export const maxDuration = 60;
const STEP_TIMEOUT_MS = 12_000;

export async function POST(request: Request) {
  const parsed = investigateRequestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: "Invalid readings" }, { status: 400 });
  }
  const { readings } = parsed.data;
  const encoder = new TextEncoder();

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
          ...llmAgentsFromEnv(),
          timeoutMs: STEP_TIMEOUT_MS,
          onTrace: (step) => send("trace", step),
        });
        send("report", report);
      } catch (error) {
        console.error("Investigation failed:", error);
        send("error", {
          message: error instanceof Error ? error.message : "Investigation failed",
        });
      } finally {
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
