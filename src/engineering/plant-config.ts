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
  /** Synthetic settings for how the code-only agents read the data. */
  analysis: {
    /** Samples averaged to give a "current" value. */
    currentSamples: 6,
    /** Samples used to fit a trend. */
    trendSamples: 12,
    /** A trend slower than this (units per minute) counts as steady. */
    steadyPerMin: {
      reactorTempC: 0.2,
      pressureBar: 0.02,
      feedFlowLMin: 0.5,
      coolantFlowLMin: 0.5,
    },
    /** Deviation beyond this fraction of the band width is critical. */
    criticalBandFraction: 0.5,
    /** Fractional change from design before a flow counts as changed. */
    flowTolerance: 0.07,
    /** UA shortfall against a clean jacket before it counts as degraded. */
    uaLossTolerance: 0.05,
    /** Heat margin within ± this (kJ/min) counts as balanced. */
    heatMarginToleranceKJMin: 500,
    /** Allowed gap between measured and temperature-implied pressure. */
    pressureToleranceBar: 0.1,
    /** A fault signature scoring at least this is a plausible cause. */
    plausibleScore: 0.7,
    /** Relative error the verifier allows on a quoted number, beyond rounding. */
    valueTolerance: 0.005,
  },
} as const;

export type PlantConfig = typeof PLANT_CONFIG;
