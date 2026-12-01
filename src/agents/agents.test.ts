import { describe, expect, it } from "vitest";
import type { CauseId } from "@/schemas/claim";
import type { Evidence } from "@/schemas/evidence";
import { engineeringOutputSchema, monitoringOutputSchema } from "@/schemas/outputs";
import { createSimulator } from "@/simulation/cstr";
import { runEngineering } from "./engineering";
import { runMonitoring } from "./monitoring";

const SEEDS = [1, 2, 3, 4, 5];

/** Noisy readings: 5 minutes normal, then an optional fault for `minutes`. */
function scenario(fault: CauseId | null, minutes: number, seed = 1) {
  const sim = createSimulator({ seed });
  const readings = sim.advance(30);
  if (fault) sim.inject(fault);
  return [...readings, ...sim.advance(minutes * 6)];
}

function investigate(fault: CauseId | null, minutes: number, seed = 1) {
  const readings = scenario(fault, minutes, seed);
  return { monitoring: runMonitoring(readings), engineering: runEngineering(readings) };
}

const alerted = (r: ReturnType<typeof investigate>) =>
  r.monitoring.alerts.map((a) => a.variable).sort();

describe.each(SEEDS)("with sensor noise, seed %i", (seed) => {
  it("raises nothing in normal operation", () => {
    const result = investigate(null, 30, seed);
    expect(result.monitoring.alerts).toEqual([]);
    expect(result.engineering.state).toEqual({
      coolantFlow: "normal",
      feedFlow: "normal",
      heatTransfer: "normal",
      heatBalance: "balanced",
      pressureMatchesTemperature: true,
    });
  });

  it("S1: finds reduced coolant flow with a healthy jacket surface", () => {
    const result = investigate("cooling_pump_degradation", 10, seed);
    expect(alerted(result)).toEqual(["coolantFlowLMin", "pressureBar", "reactorTempC"]);
    expect(result.engineering.state).toMatchObject({
      coolantFlow: "reduced",
      feedFlow: "normal",
      heatTransfer: "normal",
      heatBalance: "heating",
    });
  });

  it("S2: finds degraded heat transfer before any alarm fires", () => {
    const result = investigate("jacket_fouling", 15, seed);
    expect(result.monitoring.alerts).toEqual([]);
    expect(result.engineering.state).toMatchObject({
      coolantFlow: "normal",
      feedFlow: "normal",
      heatTransfer: "degraded",
      heatBalance: "heating",
    });
  });

  it("S3: finds increased feed with healthy cooling", () => {
    const result = investigate("feed_surge", 15, seed);
    expect(alerted(result)).toEqual(["feedFlowLMin", "pressureBar", "reactorTempC"]);
    expect(result.engineering.state).toMatchObject({
      coolantFlow: "normal",
      feedFlow: "increased",
      heatTransfer: "normal",
      heatBalance: "heating",
    });
  });
});

describe("monitoring alerts", () => {
  const { alerts } = investigate("cooling_pump_degradation", 10).monitoring;
  const coolant = alerts.find((a) => a.variable === "coolantFlowLMin")!;

  it("reports limit, deviation, severity and onset", () => {
    expect(coolant).toMatchObject({ direction: "low", severity: "critical" });
    expect(coolant.deviation).toBeCloseTo(coolant.limit.low - coolant.value, 10);
    // Injected at 300 s; coolant leaves the band about 1.4 minutes later.
    expect(coolant.startedAt).toBeGreaterThan(360);
    expect(coolant.startedAt).toBeLessThan(450);
  });

  it("orders alerts by onset, with the cause before its effects", () => {
    expect(alerts[0].variable).toBe("coolantFlowLMin");
  });

  it("reports the trend", () => {
    expect(alerts.find((a) => a.variable === "reactorTempC")!.trend).toBe("rising");
    expect(coolant.trend).toBe("steady");
  });
});

describe("evidence", () => {
  const result = investigate("cooling_pump_degradation", 10);
  const all = [...result.monitoring.evidence, ...result.engineering.evidence];
  const byId = new Map<string, Evidence>(all.map((e) => [e.id, e]));

  it("matches the output schemas", () => {
    monitoringOutputSchema.parse(result.monitoring);
    engineeringOutputSchema.parse(result.engineering);
  });

  it("uses one ID per item, identical across agents", () => {
    for (const item of all) expect(item).toEqual(byId.get(item.id));
    const ids = result.engineering.evidence.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("resolves every cited ID", () => {
    const cited = [
      ...all.flatMap((e) => e.inputIds),
      ...result.monitoring.alerts.flatMap((a) => a.evidenceIds),
      ...result.engineering.relationships.flatMap((r) => r.evidenceIds),
    ];
    for (const id of cited) expect(byId.has(id), id).toBe(true);
  });
});

describe("edge cases", () => {
  it("refuses an empty window", () => {
    expect(() => runMonitoring([])).toThrow();
    expect(() => runEngineering([])).toThrow();
  });

  it("marks heat transfer unknown when UA cannot be inferred", () => {
    const [r] = createSimulator({ noise: 0 }).advance(1);
    const flat = { ...r, coolantInTempC: 200, coolantOutTempC: 200 };
    const result = runEngineering([flat]);
    expect(result.state.heatTransfer).toBe("unknown");
    expect(result.evidence.some((e) => e.id === "calc.ua")).toBe(false);
    engineeringOutputSchema.parse(result);
  });
});
