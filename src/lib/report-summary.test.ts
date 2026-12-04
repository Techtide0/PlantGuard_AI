import { describe, expect, it } from "vitest";
import type { Diagnoser } from "@/agents/diagnosis";
import { investigate } from "@/orchestration/orchestrator";
import { createSimulator } from "@/simulation/cstr";
import { summarizeReport } from "./report-summary";

const readings = (() => {
  const sim = createSimulator({ seed: 1 });
  const before = sim.advance(30);
  sim.inject("cooling_pump_degradation");
  return [...before, ...sim.advance(60)];
})();

describe("summarizeReport", () => {
  it("summarises a clean run", async () => {
    const diagnose: Diagnoser = async () => ({ claims: [] });
    const s = summarizeReport(await investigate(readings, { diagnose }));
    expect(s).toMatchObject({
      topCause: "Cooling pump degradation",
      topIsPlausible: true,
      critical: 4,
      rejected: 0,
      rejectedCaption: "Rejected",
      window: "0:10–15:00",
      simTime: "15:00",
    });
    expect(s.shortId).toMatch(/^RPT-[0-9A-F]{4}$/);
  });

  it("explains a fallback and says claims were still verified", async () => {
    const diagnose: Diagnoser = async () => {
      throw new Error("Gemini returned HTTP 503: overloaded");
    };
    const s = summarizeReport(await investigate(readings, { diagnose }));
    expect(s.degradedText).toBe(
      "The Diagnosis agent fell back to rule-based reasoning after Gemini returned HTTP 503. Every claim below was still verified.",
    );
    expect(s.verified).toBeGreaterThan(0);
    expect(s.verifiedOf).toBe(s.verified);
  });

  it("explains when the model request limit was reached", async () => {
    const report = await investigate(readings, {
      noModelNote: "Model request limit reached; rule-based diagnosis used.",
    });
    expect(summarizeReport(report).degradedText).toBe(
      "The Diagnosis agent fell back to rule-based reasoning because the model request limit was reached. Every claim below was still verified.",
    );
  });

  it("says when the model review was skipped", async () => {
    const report = await investigate(readings, {
      review: async () => {
        throw new Error("Gemini returned HTTP 503");
      },
    });
    expect(summarizeReport(report).degradedText).toContain("skipped the model review");
    expect(summarizeReport(report).degradedText).toContain("not the model review");
  });

  it("counts a claim rejected then fixed on retry", async () => {
    const bad = {
      id: "bad",
      kind: "observation" as const,
      text: "Coolant flow dropped to 40 L/min.",
      evidenceIds: ["reading.coolantFlowLMin"],
      citedValues: [],
      confidence: 0.9,
    };
    const good = { ...bad, id: "good", text: "Coolant flow is below its normal band." };
    let calls = 0;
    const diagnose: Diagnoser = async () => ({ claims: [++calls === 1 ? bad : good] });
    const s = summarizeReport(await investigate(readings, { diagnose }));
    expect(s).toMatchObject({
      rejected: 1,
      rejectedAfterRetry: 0,
      retried: true,
      rejectedCaption: "Rejected, then fixed on retry",
    });
  });

  it("reports no matched cause in normal operation", async () => {
    const calm = createSimulator({ seed: 1 }).advance(60);
    const s = summarizeReport(await investigate(calm));
    expect(s.topIsPlausible).toBe(false);
    expect(s.topCause).toBe("No fault signature matched");
  });
});
