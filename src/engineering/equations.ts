/**
 * Pure physics, shared by the simulator and the Engineering Agent.
 * Units: litres, minutes, mol, kJ, °C.
 */
import type { Reading } from "@/schemas/reading";
import { PLANT_CONFIG } from "./plant-config";

const GAS_CONSTANT_J_MOL_K = 8.314;

export const toKelvin = (celsius: number) => celsius + 273.15;

/** Arrhenius: k = A · exp(−Ea / (R·T)), with A fixed by kRef at refTempC. */
export function rateConstantPerMin(tempC: number): number {
  const { activationEnergyJMol, kRefPerMin, refTempC } = PLANT_CONFIG.reaction;
  const exponent =
    (activationEnergyJMol / GAS_CONSTANT_J_MOL_K) *
    (1 / toKelvin(refTempC) - 1 / toKelvin(tempC));
  return kRefPerMin * Math.exp(exponent);
}

/** r = k · C_A, in mol/(L·min). */
export function reactionRate(tempC: number, concentrationMolL: number): number {
  return rateConstantPerMin(tempC) * concentrationMolL;
}

/** Q_gen = (−ΔH) · r · V, in kJ/min. */
export function heatGenerated(tempC: number, concentrationMolL: number): number {
  const { deltaHKJMol } = PLANT_CONFIG.reaction;
  return -deltaHKJMol * reactionRate(tempC, concentrationMolL) * PLANT_CONFIG.reactor.volumeL;
}

/** Heat absorbed warming the feed to reactor temperature: F·ρ·Cp·(T − T_in). */
export function feedSensibleHeat(
  feedFlowLMin: number,
  feedTempC: number,
  reactorTempC: number,
): number {
  const { densityKgL, cpKJKgK } = PLANT_CONFIG.reactor;
  return feedFlowLMin * densityKgL * cpKJKgK * (reactorTempC - feedTempC);
}

/** Heat capacity rate of the coolant stream, kJ/(min·K). */
export function coolantCapacityRate(coolantFlowLMin: number): number {
  const { densityKgL, cpKJKgK } = PLANT_CONFIG.coolant;
  return coolantFlowLMin * densityKgL * cpKJKgK;
}

/** Cooling duty measured on the coolant side, kJ/min. */
export function coolingDuty(
  r: Pick<Reading, "coolantFlowLMin" | "coolantInTempC" | "coolantOutTempC">,
): number {
  return coolantCapacityRate(r.coolantFlowLMin) * (r.coolantOutTempC - r.coolantInTempC);
}

/**
 * UA inferred from measurements: Q_cool = UA·(T − T_c), T_c = mean jacket temperature.
 * Returns null when there is no temperature difference to infer it from.
 */
export function inferredUA(
  r: Pick<Reading, "reactorTempC" | "coolantFlowLMin" | "coolantInTempC" | "coolantOutTempC">,
): number | null {
  const drivingForce = r.reactorTempC - (r.coolantInTempC + r.coolantOutTempC) / 2;
  return drivingForce > 0 ? coolingDuty(r) / drivingForce : null;
}

/**
 * Net heat removal minus generation, kJ/min:
 * margin = Q_cool + Q_feed − Q_gen = −V·ρ·Cp·dT/dt.
 * About zero at steady state; negative means the reactor is heating up.
 */
export function heatMargin(r: Reading): number {
  return (
    coolingDuty(r) +
    feedSensibleHeat(r.feedFlowLMin, r.feedTempC, r.reactorTempC) -
    heatGenerated(r.reactorTempC, r.concentrationMolL)
  );
}

export function vapourPressureBar(tempC: number): number {
  const { refBar, refTempC, bKelvin } = PLANT_CONFIG.pressure;
  return refBar * Math.exp(bKelvin * (1 / toKelvin(refTempC) - 1 / toKelvin(tempC)));
}
