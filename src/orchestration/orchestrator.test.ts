import { describe, expect, it } from "vitest";
import type { Diagnoser } from "@/agents/diagnosis";
import type { CauseId, Claim } from "@/schemas/claim";
import { createSimulator } from "@/simulation/cstr";
import { investigate } from "./orchestrator";

function scenario(fault: CauseId | null, minutes: number, seed = 1) {
  const sim = createSimulator({ seed });
  const readings = sim.advance(30);
  if (fault) sim.inject(fault);
  return [...readings, ...sim.advance(minutes * 6)];
}

const CASES: [CauseId, number][] = [
  ["cooling_pump_degradation", 2],
  ["cooling_pump_degradation", 10],
  ["cooling_pump_degradation", 60],
  ["jacket_fouling", 15],
  ["jacket_fouling", 60],
  ["feed_surge", 3],
  ["feed_surge", 15],
  ["feed_surge", 60],
];

describe.each([1, 2, 3, 4, 5])("rule-based pipeline, seed %i", (seed) => {
  it.each(CASES)("identifies %s after %i min with no rejected claims", async (fault, min) => {
    const report = await investigate(scenario(fault, min, seed));
    expect(report.rankedCauses[0].causeId).toBe(fault);
    expect(report.rankedCauses[0].score).toBe(1);
    expect(report.rankedCauses[1].score).toBeLessThan(0.7);
    expect(report.rankedCauses[0].claims.some((c) => c.kind === "action")).toBe(true);
    expect(report.rejectedClaims).toEqual([]);
  });

  it("makes no claims in normal operation", async () => {
    const report = await investigate(scenario(null, 30, seed));
    expect(report.rankedCauses.flatMap((c) => c.claims)).toEqual([]);
    expect(report.riskFlags).toEqual([]);
    expect(report.uncertainty[0]).toContain("No fault signature");
  });
});

const claim = (over: Partial<Claim>): Claim => ({
  id: "x",
  kind: "cause",
  causeId: "feed_surge",
  text: "The evidence points to a feed surge.",
  evidenceIds: ["calc.feedFlowChange"],
  citedValues: [],
  confidence: 0.8,
  ...over,
});

const wrongCause = claim({
  id: "bad",
  causeId: "cooling_pump_degradation",
  text: "The cooling pump has failed.",
  evidenceIds: ["calc.coolantFlowChange"],
});

describe("retry loop", () => {
  const readings = scenario("feed_surge", 15);

  it("sends rejected claims back once and traces both attempts", async () => {
    const received: number[] = [];
    const diagnose: Diagnoser = async ({ feedback }) => {
      received.push(feedback?.length ?? 0);
      return { claims: feedback ? [claim({})] : [wrongCause] };
    };
    const report = await investigate(readings, { diagnose });

    expect(received).toEqual([0, 1]);
    expect(report.trace.map((r) => `${r.agent}:${r.attempt}`)).toEqual([
      "monitoring:1",
      "engineering:1",
      "knowledge:1",
      "diagnosis:1",
      "verification:1",
      "diagnosis:2",
      "verification:2",
    ]);
    expect(report.rejectedClaims.map((r) => r.claim.id)).toEqual(["bad"]);
    expect(report.rankedCauses[0].claims.map((c) => c.id)).toEqual(["x"]);
    expect(report.degraded).toBe(false);
  });

  it("stops after one retry", async () => {
    let calls = 0;
    const report = await investigate(readings, {
      diagnose: async () => {
        calls++;
        return { claims: [wrongCause] };
      },
    });
    expect(calls).toBe(2);
    expect(report.rejectedClaims.map((r) => r.attempt)).toEqual([1, 2]);
  });

  it("skips the retry when everything is accepted", async () => {
    const report = await investigate(readings, {
      diagnose: async () => ({ claims: [claim({})] }),
    });
    expect(report.trace).toHaveLength(5);
  });

  it("uses rule claims if the diagnoser fails during a retry", async () => {
    let calls = 0;
    const report = await investigate(readings, {
      diagnose: async () => {
        calls++;
        if (calls === 1) return { claims: [wrongCause] };
        throw new Error("diagnoser failed");
      },
    });

    expect(calls).toBe(2);
    expect(report.rankedCauses.find((cause) => cause.causeId === "feed_surge")!.claims.length)
      .toBeGreaterThan(0);
  });

  it("keeps the original reading values if the caller mutates them during diagnosis", async () => {
    const mutableReadings = [...readings];
    let originalFlow = 0;
    const report = await investigate(mutableReadings, {
      diagnose: async ({ evidence }) => {
        originalFlow = evidence.find((item) => item.id === "reading.feedFlowLMin")!.value!;
        for (const reading of mutableReadings) reading.feedFlowLMin = 10_000;
        return {
          claims: [
            claim({
              id: "original-window",
              kind: "observation",
              causeId: undefined,
              text: `Feed flow is ${originalFlow.toFixed(1)} L/min.`,
              evidenceIds: ["reading.feedFlowLMin"],
              citedValues: [{ evidenceId: "reading.feedFlowLMin", value: originalFlow }],
            }),
          ],
        };
      },
    });

    expect(report.observations.map((observation) => observation.id)).toContain("original-window");
    expect(report.evidence.find((item) => item.id === "reading.feedFlowLMin")!.value).toBe(originalFlow);
  });

  it("keeps the snapshot start time if the caller mutates readings during diagnosis", async () => {
    const mutableReadings = [...readings];
    const originalStart = mutableReadings[0].t;
    const report = await investigate(mutableReadings, {
      diagnose: async () => {
        mutableReadings[0].t += 10_000;
        return { claims: [] };
      },
    });

    expect(report.window.fromT).toBe(originalStart);
  });
});

describe("fallback mode", () => {
  const readings = scenario("cooling_pump_degradation", 10);

  const broken: [string, Diagnoser, RegExp][] = [
    [
      "throws",
      async () => {
        throw new Error("429 rate limited");
      },
      /rate limited/,
    ],
    ["times out", () => new Promise(() => {}), /Timed out/],
    ["returns bad output", async () => ({ claims: "nonsense" }) as never, /claims/],
  ];

  it.each(broken)("still reports when the model %s", async (_, diagnose, note) => {
    const report = await investigate(readings, { diagnose, timeoutMs: 50 });
    const step = report.trace.find((r) => r.agent === "diagnosis")!;
    expect(step.status).toBe("degraded");
    expect(step.note).toMatch(note);
    expect(report.degraded).toBe(true);
    expect(report.rankedCauses[0].claims.length).toBeGreaterThan(0);
  });

  it("marks diagnosis degraded when no model is configured", async () => {
    const seen: string[] = [];
    const report = await investigate(readings, { onTrace: (r) => seen.push(r.agent) });
    expect(report.degraded).toBe(true);
    expect(seen).toEqual(report.trace.map((r) => r.agent));
  });
});
