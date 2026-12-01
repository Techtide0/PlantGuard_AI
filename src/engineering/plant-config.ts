/**
 * Synthetic plant configuration. None of these values describe a real plant.
 * Operating limits live here and nowhere else.
 */
export const PLANT_CONFIG = {
  reactor: {
    volumeL: 1000,
    densityKgL: 1.0,
    cpKJKgK: 3.5,
  },
  reaction: {
    /** Exothermic, so ΔH is negative. */
    deltaHKJMol: -250,
    activationEnergyJMol: 60_000,
    /** Rate constant at the reference temperature; fixes the pre-exponential factor. */
    kRefPerMin: 0.36,
    refTempC: 150,
    feedConcentrationMolL: 2.0,
  },
  coolant: {
    densityKgL: 1.0,
    cpKJKgK: 4.18,
    /** UA scales with (flow / design flow) ^ exponent. */
    uaFlowExponent: 0.8,
  },
  /** Synthetic vapour-pressure curve: P = refBar · exp(B · (1/Tref − 1/T)). */
  pressure: {
    refBar: 5.0,
    refTempC: 150,
    bKelvin: 3342,
  },
  design: {
    reactorTempC: 150,
    feedFlowLMin: 90,
    feedTempC: 100,
    coolantFlowLMin: 80,
    coolantInTempC: 60,
  },
  normalBands: {
    reactorTempC: { low: 140, high: 160 },
    pressureBar: { low: 4, high: 6 },
    feedFlowLMin: { low: 80, high: 100 },
    coolantFlowLMin: { low: 70, high: 90 },
  },
} as const;

export type PlantConfig = typeof PLANT_CONFIG;
