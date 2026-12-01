import { describe, expect, it } from "vitest";
import { uaFor } from "@/engineering/design-basis";
import { coolingDuty, heatMargin, inferredUA } from "@/engineering/equations";
import { PLANT_CONFIG } from "@/engineering/plant-config";
import type { CauseId } from "@/schemas/claim";
import { readingSchema, type Reading } from "@/schemas/reading";
import { createSimulator } from "./cstr";

const { normalBands, design, reactor } = PLANT_CONFIG;
const SAMPLES_PER_MIN = 6;

/** Runs 5 minutes of normal operation, then the fault for `minutes`. */
function runFault(id: CauseId, minutes: number) {
  const sim = createSimulator({ noise: 0 });
  const before = sim.advance(5 * SAMPLES_PER_MIN);
  sim.inject(id);
  const after = sim.advance(minutes * SAMPLES_PER_MIN);
  return { before: before.at(-1)!, after, end: after.at(-1)! };
}

function expectInBands(r: Reading) {
  for (const [key, band] of Object.entries(normalBands)) {
    const value = r[key as keyof typeof normalBands];
    expect(value, key).toBeGreaterThanOrEqual(band.low);
    expect(value, key).toBeLessThanOrEqual(band.high);
  }
}

describe("normal operation", () => {
  it("holds the design steady state for two hours", () => {
    const readings = createSimulator({ noise: 0 }).advance(120 * SAMPLES_PER_MIN);
    const end = readings.at(-1)!;
    expect(end.reactorTempC).toBeCloseTo(design.reactorTempC, 6);
    expect(heatMargin(end)).toBeCloseTo(0, 4);
    readings.forEach(expectInBands);
  });

  it("stays inside the normal bands with sensor noise", () => {
    createSimulator({ seed: 7 }).advance(60 * SAMPLES_PER_MIN).forEach(expectInBands);
  });

  it("produces readings that match the schema", () => {
    for (const r of createSimulator().advance(10)) readingSchema.parse(r);
  });

  it("is reproducible for a given seed", () => {
    const run = (seed: number) => createSimulator({ seed }).advance(30);
    expect(run(3)).toEqual(run(3));
    expect(run(3)).not.toEqual(run(4));
  });
});

describe("S1 cooling pump degradation", () => {
  const { after, end } = runFault("cooling_pump_degradation", 40);

  it("drops coolant flow and UA, and raises temperature and pressure out of band", () => {
    expect(end.coolantFlowLMin).toBeLessThan(normalBands.coolantFlowLMin.low);
    expect(inferredUA(end)!).toBeLessThan(0.8 * uaFor(design.coolantFlowLMin, 0));
    expect(end.reactorTempC).toBeGreaterThan(normalBands.reactorTempC.high);
    expect(end.pressureBar).toBeGreaterThan(normalBands.pressureBar.high);
  });

  it("shows a negative heat margin while heating", () => {
    expect(Math.min(...after.map(heatMargin))).toBeLessThan(-500);
  });

  it("leaves feed flow normal", () => {
    expect(end.feedFlowLMin).toBe(design.feedFlowLMin);
  });
});

describe("S2 jacket fouling", () => {
  const { before, end } = runFault("jacket_fouling", 60);

  it("lowers UA while coolant and feed flows stay normal", () => {
    expect(inferredUA(end)!).toBeLessThan(0.8 * inferredUA(before)!);
    expect(end.coolantFlowLMin).toBe(design.coolantFlowLMin);
    expect(end.feedFlowLMin).toBe(design.feedFlowLMin);
    expect(end.reactorTempC).toBeGreaterThan(before.reactorTempC + 5);
  });

  it("drifts more slowly than a pump failure", () => {
    const pump = runFault("cooling_pump_degradation", 10).end;
    const fouling = runFault("jacket_fouling", 10).end;
    expect(fouling.reactorTempC).toBeLessThan(pump.reactorTempC - 3);
  });
});

describe("S3 feed surge", () => {
  const { before, end } = runFault("feed_surge", 40);

  it("raises feed flow and temperature", () => {
    expect(end.feedFlowLMin).toBeGreaterThan(normalBands.feedFlowLMin.high);
    expect(end.reactorTempC).toBeGreaterThan(normalBands.reactorTempC.high);
  });

  it("keeps cooling healthy, which contradicts a cooling-failure hypothesis", () => {
    expect(end.coolantFlowLMin).toBe(design.coolantFlowLMin);
    expect(inferredUA(end)!).toBeCloseTo(inferredUA(before)!, 6);
    expect(coolingDuty(end)).toBeGreaterThan(coolingDuty(before));
  });
});

describe("physics consistency", () => {
  it("heat margin from sensors equals -V·ρ·Cp·dT/dt", () => {
    const sim = createSimulator({ noise: 0, sampleSec: 1 });
    sim.inject("cooling_pump_degradation");
    const [a, b, c] = sim.advance(602).slice(-3);
    const dTdtPerMin = (c.reactorTempC - a.reactorTempC) / ((c.t - a.t) / 60);
    const expected = -reactor.volumeL * reactor.densityKgL * reactor.cpKJKgK * dTdtPerMin;
    expect(heatMargin(b) / expected).toBeCloseTo(1, 3);
  });

  it("recovers after faults are cleared", () => {
    const sim = createSimulator({ noise: 0 });
    sim.inject("cooling_pump_degradation");
    sim.advance(20 * SAMPLES_PER_MIN);
    sim.clearFaults();
    const end = sim.advance(180 * SAMPLES_PER_MIN).at(-1)!;
    expect(end.reactorTempC).toBeCloseTo(design.reactorTempC, 1);
  });
});
