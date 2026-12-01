/**
 * Jacketed CSTR with fault injection.
 *
 *   V·ρ·Cp·dT/dt = F·ρ·Cp·(T_in − T) + (−ΔH)·r·V − Q_cool
 *   dC_A/dt      = (F/V)·(C_A,in − C_A) − r
 *
 * The jacket is quasi-steady: heat through the wall, UA·(T − T_c), equals heat
 * carried away by the coolant, with T_c the mean of coolant inlet and outlet.
 */
import {
  coolantCapacityRate,
  feedSensibleHeat,
  heatGenerated,
  rateConstantPerMin,
  reactionRate,
  vapourPressureBar,
} from "@/engineering/equations";
import { PLANT_CONFIG } from "@/engineering/plant-config";
import type { CauseId } from "@/schemas/claim";
import type { Reading } from "@/schemas/reading";
import { FAULTS, type Disturbance } from "./faults";
import { createGaussian } from "./noise";

const { reactor, reaction, coolant, design } = PLANT_CONFIG;

const SUBSTEP_SEC = 1;

export interface ReactorState {
  tempC: number;
  concentrationMolL: number;
}

/** Concentration that holds steady at the design temperature and feed. */
function designConcentration(): number {
  const residenceMin = reactor.volumeL / design.feedFlowLMin;
  return (
    reaction.feedConcentrationMolL /
    (1 + rateConstantPerMin(design.reactorTempC) * residenceMin)
  );
}

/** Clean-jacket UA at design flow, chosen so the design point is a steady state. */
function designUA(): number {
  const duty =
    heatGenerated(design.reactorTempC, designConcentration()) -
    feedSensibleHeat(design.feedFlowLMin, design.feedTempC, design.reactorTempC);
  const capacity = coolantCapacityRate(design.coolantFlowLMin);
  const jacketMeanC = design.coolantInTempC + duty / (2 * capacity);
  return duty / (design.reactorTempC - jacketMeanC);
}

const DESIGN_UA = designUA();

export function uaFor(coolantFlowLMin: number, fouling: number): number {
  const flowRatio = coolantFlowLMin / design.coolantFlowLMin;
  return DESIGN_UA * flowRatio ** coolant.uaFlowExponent * (1 - fouling);
}

/** Cooling duty (kJ/min) and coolant outlet temperature for a reactor temperature. */
export function jacket(reactorTempC: number, d: Disturbance) {
  const ua = uaFor(d.coolantFlowLMin, d.fouling);
  const capacity = coolantCapacityRate(d.coolantFlowLMin);
  if (capacity === 0) return { dutyKJMin: 0, outTempC: reactorTempC };
  // Series combination of wall conductance and coolant capacity rate.
  const conductance = (ua * 2 * capacity) / (ua + 2 * capacity);
  const dutyKJMin = conductance * (reactorTempC - design.coolantInTempC);
  return { dutyKJMin, outTempC: design.coolantInTempC + dutyKJMin / capacity };
}

export function derivatives(s: ReactorState, d: Disturbance) {
  const heatCapacity = reactor.volumeL * reactor.densityKgL * reactor.cpKJKgK;
  const dTemp =
    (heatGenerated(s.tempC, s.concentrationMolL) -
      feedSensibleHeat(d.feedFlowLMin, design.feedTempC, s.tempC) -
      jacket(s.tempC, d).dutyKJMin) /
    heatCapacity;
  const dConcentration =
    (d.feedFlowLMin / reactor.volumeL) *
      (reaction.feedConcentrationMolL - s.concentrationMolL) -
    reactionRate(s.tempC, s.concentrationMolL);
  return { dTemp, dConcentration };
}

/** One fourth-order Runge–Kutta step. */
function rk4(s: ReactorState, d: Disturbance, dtMin: number): ReactorState {
  const at = (k: ReturnType<typeof derivatives>, h: number): ReactorState => ({
    tempC: s.tempC + k.dTemp * h,
    concentrationMolL: s.concentrationMolL + k.dConcentration * h,
  });
  const k1 = derivatives(s, d);
  const k2 = derivatives(at(k1, dtMin / 2), d);
  const k3 = derivatives(at(k2, dtMin / 2), d);
  const k4 = derivatives(at(k3, dtMin), d);
  return {
    tempC: s.tempC + (dtMin / 6) * (k1.dTemp + 2 * k2.dTemp + 2 * k3.dTemp + k4.dTemp),
    concentrationMolL: Math.max(
      0,
      s.concentrationMolL +
        (dtMin / 6) *
          (k1.dConcentration +
            2 * k2.dConcentration +
            2 * k3.dConcentration +
            k4.dConcentration),
    ),
  };
}

/** One-sigma sensor noise per variable. */
const SENSOR_SIGMA: Record<Exclude<keyof Reading, "t">, number> = {
  reactorTempC: 0.15,
  pressureBar: 0.02,
  feedFlowLMin: 0.5,
  feedTempC: 0.1,
  coolantFlowLMin: 0.5,
  coolantInTempC: 0.1,
  coolantOutTempC: 0.15,
  concentrationMolL: 0.003,
};

export interface SimulatorOptions {
  seed?: number;
  /** Multiplier on sensor noise; 0 gives exact values. */
  noise?: number;
  sampleSec?: number;
}

export function createSimulator({ seed = 1, noise = 1, sampleSec = 10 }: SimulatorOptions = {}) {
  const gaussian = createGaussian(seed);
  const faults = new Map<CauseId, number>(); // fault id → onset time (s)
  let t = 0;
  let state: ReactorState = {
    tempC: design.reactorTempC,
    concentrationMolL: designConcentration(),
  };

  function disturbanceAt(timeSec: number): Disturbance {
    let d: Disturbance = {
      feedFlowLMin: design.feedFlowLMin,
      coolantFlowLMin: design.coolantFlowLMin,
      fouling: 0,
    };
    for (const [id, onset] of faults) {
      const fault = FAULTS[id];
      const strength = Math.min(1, Math.max(0, (timeSec - onset) / 60 / fault.rampMin));
      d = fault.apply(d, strength);
    }
    return d;
  }

  function read(): Reading {
    const d = disturbanceAt(t);
    const exact: Omit<Reading, "t"> = {
      reactorTempC: state.tempC,
      pressureBar: vapourPressureBar(state.tempC),
      feedFlowLMin: d.feedFlowLMin,
      feedTempC: design.feedTempC,
      coolantFlowLMin: d.coolantFlowLMin,
      coolantInTempC: design.coolantInTempC,
      coolantOutTempC: jacket(state.tempC, d).outTempC,
      concentrationMolL: state.concentrationMolL,
    };
    const reading: Reading = { t, ...exact };
    for (const key of Object.keys(SENSOR_SIGMA) as (keyof typeof SENSOR_SIGMA)[]) {
      reading[key] = exact[key] + noise * SENSOR_SIGMA[key] * gaussian();
    }
    return reading;
  }

  return {
    /** Starts a fault ramp at the current simulated time. Re-injecting has no effect. */
    inject(id: CauseId) {
      if (!faults.has(id)) faults.set(id, t);
    },
    /** Removes all faults; the process then recovers on its own dynamics. */
    clearFaults() {
      faults.clear();
    },
    activeFaults: () => [...faults.keys()],
    read,
    /** Advances the plant and returns one reading per sample interval. */
    advance(samples: number): Reading[] {
      const readings: Reading[] = [];
      for (let i = 0; i < samples; i++) {
        for (let elapsed = 0; elapsed < sampleSec; ) {
          const step = Math.min(SUBSTEP_SEC, sampleSec - elapsed);
          state = rk4(state, disturbanceAt(t + step / 2), step / 60);
          t += step;
          elapsed += step;
        }
        readings.push(read());
      }
      return readings;
    },
  };
}

export type Simulator = ReturnType<typeof createSimulator>;
