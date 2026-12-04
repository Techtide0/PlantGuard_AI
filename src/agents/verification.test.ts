import { describe, expect, it } from "vitest";
import { scoreHypotheses } from "@/engineering/scoring";
import type { Claim } from "@/schemas/claim";
import { createSimulator } from "@/simulation/cstr";
import { runEngineering } from "./engineering";
import { numbersIn, runVerification } from "./verification";

const sim = createSimulator({ seed: 1 });
sim.advance(30);
sim.inject("feed_surge");
const readings = sim.advance(90);

const feed = runEngineering(readings).evidence.find((e) => e.id === "reading.feedFlowLMin")!
  .value!;

const base: Claim = {
  id: "c",
  kind: "observation",
  text: "Feed flow is high.",
  evidenceIds: ["reading.feedFlowLMin"],
  citedValues: [],
  confidence: 0.9,
};

const rules = (claim: Partial<Claim>) =>
  runVerification(readings, [{ ...base, ...claim }], 1).rejected[0]?.reasons.map(
    (r) => r.rule,
  ) ?? [];

describe("verification rules", () => {
  it("accepts a supported claim with a correctly rounded number", () => {
    expect(
      rules({
        text: `Feed flow is ${feed.toFixed(0)} L/min.`,
        citedValues: [{ evidenceId: "reading.feedFlowLMin", value: feed }],
      }),
    ).toEqual([]);
  });

  it("rejects a claim with no evidence", () => {
    expect(rules({ evidenceIds: [] })).toEqual(["missing_evidence"]);
  });

  it("rejects invented evidence", () => {
    expect(rules({ evidenceIds: ["calc.madeUp"] })).toEqual(["unknown_evidence"]);
  });

  it("rejects reference evidence outside the retrieved candidates", () => {
    expect(rules({ evidenceIds: ["ref.cooling-pump"] })).toEqual(["unknown_evidence"]);
  });

  it("rejects a wrong number in the text", () => {
    expect(rules({ text: "Feed flow is 95 L/min." })).toEqual(["value_mismatch"]);
  });

  it("rejects a wrong cited value", () => {
    expect(
      rules({ citedValues: [{ evidenceId: "reading.feedFlowLMin", value: feed * 0.9 }] }),
    ).toEqual(["value_mismatch"]);
  });

  it("rejects a value attributed to evidence the claim does not cite", () => {
    expect(
      rules({ citedValues: [{ evidenceId: "reading.pressureBar", value: 6 }] }),
    ).toEqual(["value_mismatch"]);
  });

  it("rejects the cooling-failure hypothesis during a feed surge", () => {
    const claim: Partial<Claim> = {
      kind: "cause",
      causeId: "cooling_pump_degradation",
      text: "The cooling pump has failed.",
      evidenceIds: ["reading.coolantFlowLMin"],
    };
    expect(rules(claim)).toEqual(["contradicted_by_evidence"]);
  });

  it("accepts a library action quoted with its reference", () => {
    expect(
      rules({
        kind: "action",
        causeId: "feed_surge",
        text: "Confirm the feed flow reading and check the upstream flow controller.",
        evidenceIds: ["ref.feed-surge"],
      }),
    ).toEqual([]);
  });

  it("rejects an action that names no cause", () => {
    expect(
      rules({
        kind: "action",
        text: "Confirm the feed flow reading and check the upstream flow controller.",
        evidenceIds: ["ref.feed-surge"],
      }),
    ).toEqual(["unsupported_action"]);
  });

  it.each([
    ["an invented action", "Close the feed valve now.", "ref.feed-surge"],
    [
      "an action cited to the wrong reference",
      "Confirm the feed flow reading and check the upstream flow controller.",
      "ref.cooling-pump",
    ],
    ["an action with no reference", "Close the feed valve now.", "reading.feedFlowLMin"],
  ])("rejects %s", (_, text, evidenceId) => {
    expect(
      rules({ kind: "action", causeId: "feed_surge", text, evidenceIds: [evidenceId] }),
    ).toEqual(
      evidenceId === "ref.cooling-pump"
        ? ["unknown_evidence", "unsupported_action"]
        : ["unsupported_action"],
    );
  });
});

describe("number extraction", () => {
  it("reads decimals and thousands separators but not digits inside names", () => {
    expect(numbersIn("T2 sensor: 36,000 kJ/min, down 4.5%.").map((n) => n.value)).toEqual([
      36000, 4.5,
    ]);
  });

  it("parses scientific notation and its rounding scale", () => {
    expect(numbersIn("1.23e2 and 1e-3")).toEqual([
      { value: 123, decimals: 0 },
      { value: 0.001, decimals: 3 },
    ]);
  });

  it("marks unsupported scientific notation as a non-matching value", () => {
    expect(Number.isNaN(numbersIn("1e9999")[0].value)).toBe(true);
  });
});

describe("uncertain heat-transfer scoring", () => {
  it("does not claim there is no shortfall when heat transfer is unknown", () => {
    const engineering = runEngineering(readings);
    const jacket = scoreHypotheses({
      ...engineering,
      state: { ...engineering.state, heatTransfer: "unknown" },
    }).find((hypothesis) => hypothesis.causeId === "jacket_fouling")!;

    expect(jacket.contradicting.map((check) => check.statement)).toContain(
      "Heat transfer is not confirmed to be below a clean jacket at this coolant flow.",
    );
  });
});
