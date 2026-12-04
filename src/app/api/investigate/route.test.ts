import { afterEach, describe, expect, it, vi } from "vitest";
import { createSimulator } from "@/simulation/cstr";

const mocks = vi.hoisted(() => ({
  diagnose: vi.fn(),
  review: vi.fn(),
}));

vi.mock("@/llm", () => ({
  llmAgentsFromEnv: () => mocks,
}));

import { POST } from "./route";

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe("investigation response budget", () => {
  it("reaches the report event after four near-timeout model calls", async () => {
    vi.useFakeTimers();
    let diagnosisAttempt = 0;
    const waitForModel = () =>
      new Promise<void>((resolve) => setTimeout(resolve, 11_000));
    mocks.diagnose.mockImplementation(async () => {
      await waitForModel();
      diagnosisAttempt++;
      return {
        claims:
          diagnosisAttempt === 1
            ? [
                {
                  id: "wrong-cause",
                  kind: "cause",
                  causeId: "feed_surge",
                  text: "The evidence matches a feed surge.",
                  evidenceIds: ["reading.feedFlowLMin"],
                  citedValues: [],
                  confidence: 0.8,
                },
              ]
            : [
                {
                  id: "normal-coolant",
                  kind: "observation",
                  text: "Coolant flow is normal.",
                  evidenceIds: ["reading.coolantFlowLMin"],
                  citedValues: [],
                  confidence: 0.8,
                },
              ],
      };
    });
    mocks.review.mockImplementation(async () => {
      await waitForModel();
      return [];
    });

    const readings = createSimulator({ seed: 7 }).advance(90);
    const response = await POST(
      new Request("http://localhost/api/investigate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ readings }),
      }),
    );
    const body = response.text();

    await vi.advanceTimersByTimeAsync(44_000);
    const events = await body;

    expect(response.status).toBe(200);
    expect(mocks.diagnose).toHaveBeenCalledTimes(2);
    expect(mocks.review).toHaveBeenCalledTimes(2);
    expect(events).toContain("event: report");
    expect(events).not.toContain("event: error");
  });
});
