import { describe, expect, it } from "vitest";
import { claimSchema, incidentReportSchema, REPORT_DISCLAIMER } from ".";

const claim = {
  id: "c1",
  kind: "cause",
  text: "Coolant flow has fallen.",
  evidenceIds: ["e1"],
  confidence: 0.8,
};

const report = (evidenceIds: string[]) => ({
  id: "r1",
  createdAt: "2026-12-01T00:00:00Z",
  degraded: false,
  window: { fromT: 0, toT: 900 },
  disclaimer: REPORT_DISCLAIMER,
  timeline: [],
  alerts: [],
  observations: [],
  evidence: [{ id: "e1", kind: "reading", label: "Coolant flow", value: 45 }],
  rankedCauses: [
    { causeId: "cooling_pump_degradation", score: 0.9, claims: [{ ...claim, evidenceIds }] },
  ],
  rejectedClaims: [],
  uncertainty: [],
  riskFlags: [],
  references: [],
  trace: [],
});

describe("claim", () => {
  it("accepts an unsupported claim so the verifier can reject it", () => {
    expect(claimSchema.safeParse({ ...claim, evidenceIds: [] }).success).toBe(true);
  });

  it("rejects confidence outside 0 to 1", () => {
    expect(claimSchema.safeParse({ ...claim, confidence: 1.2 }).success).toBe(false);
  });
});

describe("incident report", () => {
  it("accepts a traceable accepted claim", () => {
    expect(incidentReportSchema.safeParse(report(["e1"])).success).toBe(true);
  });

  it("accepts equal window endpoints and rejects reversed endpoints", () => {
    expect(incidentReportSchema.safeParse({
      ...report(["e1"]),
      window: { fromT: 900, toT: 900 },
    }).success).toBe(true);
    expect(incidentReportSchema.safeParse({
      ...report(["e1"]),
      window: { fromT: 901, toT: 900 },
    }).success).toBe(false);
  });

  it.each([[[]], [["missing"]]])("refuses accepted claims with evidence %j", (ids) => {
    expect(incidentReportSchema.safeParse(report(ids)).success).toBe(false);
  });
});
