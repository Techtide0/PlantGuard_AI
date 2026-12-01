/** Statistics over a window of readings, shared by the code-only agents. */
import type { Evidence } from "@/schemas/evidence";
import type { Reading, ReadingVariable } from "@/schemas/reading";
import { PLANT_CONFIG } from "./plant-config";

const { currentSamples, trendSamples } = PLANT_CONFIG.analysis;

export const VARIABLES: Record<ReadingVariable, { label: string; unit: string }> = {
  reactorTempC: { label: "Reactor temperature", unit: "°C" },
  pressureBar: { label: "Reactor pressure", unit: "bar" },
  feedFlowLMin: { label: "Feed flow", unit: "L/min" },
  feedTempC: { label: "Feed temperature", unit: "°C" },
  coolantFlowLMin: { label: "Coolant flow", unit: "L/min" },
  coolantInTempC: { label: "Coolant inlet temperature", unit: "°C" },
  coolantOutTempC: { label: "Coolant outlet temperature", unit: "°C" },
  concentrationMolL: { label: "Reactant concentration", unit: "mol/L" },
};

export const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;

/** The most recent samples, which "current" values are averaged over. */
export const currentWindow = (readings: Reading[]) => readings.slice(-currentSamples);

/** Least-squares slope per minute over the trend window; 0 with under two samples. */
export function trendPerMin(readings: Reading[], variable: ReadingVariable): number {
  const recent = readings.slice(-trendSamples);
  if (recent.length < 2) return 0;
  const minutes = recent.map((r) => r.t / 60);
  const values = recent.map((r) => r[variable]);
  const tMean = mean(minutes);
  const vMean = mean(values);
  let covariance = 0;
  let variance = 0;
  for (let i = 0; i < recent.length; i++) {
    covariance += (minutes[i] - tMean) * (values[i] - vMean);
    variance += (minutes[i] - tMean) ** 2;
  }
  return variance === 0 ? 0 : covariance / variance;
}

export const readingEvidenceId = (variable: ReadingVariable) => `reading.${variable}`;

/** The same inputs always give the same item, so agents can safely share IDs. */
export function readingEvidence(readings: Reading[], variable: ReadingVariable): Evidence {
  const recent = currentWindow(readings);
  const { label, unit } = VARIABLES[variable];
  return {
    id: readingEvidenceId(variable),
    kind: "reading",
    label,
    value: mean(recent.map((r) => r[variable])),
    unit,
    t: recent[recent.length - 1].t,
    formula: `mean of last ${recent.length} samples`,
    inputIds: [],
  };
}
