import { describe, expect, it } from "vitest";
import { investigate } from "@/orchestration/orchestrator";
import { createSimulator } from "@/simulation/cstr";
import { investigateRequestSchema } from "./investigate-request";
import { createModelBudget } from "./model-budget";
import { reportToMarkdown } from "./report-markdown";
import { encodeEvent, parseEvents } from "./sse";

describe("sse", () => {
  it("round-trips events", () => {
    const text = encodeEvent("trace", { a: 1 }) + encodeEvent("report", { b: [2] });
    expect(parseEvents(text)).toEqual({
      events: [
        { event: "trace", data: { a: 1 } },
        { event: "report", data: { b: [2] } },
      ],
      rest: "",
    });
  });

  it("keeps a partial event until the rest arrives", () => {
    const whole = encodeEvent("trace", { text: "héllo\nworld" });
    const cut = Math.floor(whole.length / 2);
    const first = parseEvents(whole.slice(0, cut));
    expect(first.events).toEqual([]);
    expect(parseEvents(first.rest + whole.slice(cut)).events).toHaveLength(1);
  });

  it("skips a malformed event and keeps the next", () => {
    const text = "event: x\ndata: {oops\n\n" + encodeEvent("ok", 1);
    expect(parseEvents(text).events).toEqual([{ event: "ok", data: 1 }]);
  });
});

describe("request validation", () => {
  const readings = createSimulator({ noise: 0 }).advance(3);

  it("accepts readings", () => {
    expect(investigateRequestSchema.safeParse({ readings }).success).toBe(true);
  });

  it.each([
    ["no readings", { readings: [] }],
    ["too many readings", { readings: Array(201).fill(readings[0]) }],
    ["a bad reading", { readings: [{ ...readings[0], reactorTempC: "hot" }] }],
    ["extra fields", { readings, fault: "feed_surge" }],
  ])("rejects %s", (_, body) => {
    expect(investigateRequestSchema.safeParse(body).success).toBe(false);
  });
});

describe("markdown report", () => {
  it("includes every section and the disclaimer", async () => {
    const sim = createSimulator({ seed: 1 });
    sim.advance(30);
    sim.inject("cooling_pump_degradation");
    const markdown = reportToMarkdown(await investigate(sim.advance(60)));
    for (const heading of [
      "# PlantGuard incident report",
      "## Risk flags",
      "## Timeline",
      "## Ranked causes",
      "## Rejected claims",
      "## Uncertainty",
      "## Reference procedures to consult",
      "## Evidence",
      "## Agent trace",
      "does not control equipment",
      "cooling pump degradation",
    ]) {
      expect(markdown).toContain(heading);
    }
  });
});

describe("model budget", () => {
  const options = { perVisitor: 2, windowMs: 1000, concurrent: 2 };

  it("limits one visitor within the window, then lets them back in", () => {
    const budget = createModelBudget({ ...options, concurrent: 10 });
    expect(budget.acquire("a", 0).granted).toBe(true);
    expect(budget.acquire("a", 100).granted).toBe(true);
    expect(budget.acquire("a", 200).granted).toBe(false);
    expect(budget.acquire("b", 200).granted).toBe(true);
    expect(budget.acquire("a", 1200).granted).toBe(true);
  });

  it("limits concurrent runs across visitors, and frees a slot on release", () => {
    const budget = createModelBudget(options);
    const a = budget.acquire("a", 0);
    budget.acquire("b", 0);
    expect(budget.acquire("c", 0).granted).toBe(false);
    if (a.granted) a.release();
    expect(budget.acquire("c", 0).granted).toBe(true);
  });

  it("ignores a repeated release", () => {
    const budget = createModelBudget({ ...options, concurrent: 1 });
    const grant = budget.acquire("a", 0);
    if (!grant.granted) throw new Error("expected a grant");
    grant.release();
    grant.release();
    expect(budget.acquire("b", 0).granted).toBe(true);
    expect(budget.acquire("c", 0).granted).toBe(false);
  });
});
