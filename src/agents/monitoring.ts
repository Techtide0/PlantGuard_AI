/** Monitoring Agent (code only): readings window → alerts against configured bands. */
import { PLANT_CONFIG } from "@/engineering/plant-config";
import {
  mean,
  readingEvidence,
  trendPerMin,
  VARIABLES,
} from "@/engineering/window";
import type { Alert } from "@/schemas/alert";
import type { Evidence } from "@/schemas/evidence";
import type { MonitoringOutput } from "@/schemas/outputs";
import type { Reading } from "@/schemas/reading";

const { normalBands, analysis } = PLANT_CONFIG;

type MonitoredVariable = keyof typeof normalBands;

const outside = (value: number, band: { low: number; high: number }) =>
  value < band.low || value > band.high;

/** Time the current unbroken breach of the smoothed signal began. */
function breachStart(readings: Reading[], variable: MonitoredVariable): number {
  const smoothed = (end: number) =>
    mean(
      readings
        .slice(Math.max(0, end + 1 - analysis.currentSamples), end + 1)
        .map((r) => r[variable]),
    );
  let i = readings.length - 1;
  while (i > 0 && outside(smoothed(i - 1), normalBands[variable])) i--;
  return readings[i].t;
}

export function runMonitoring(readings: Reading[]): MonitoringOutput {
  if (readings.length === 0) throw new Error("Monitoring needs at least one reading");

  const alerts: Alert[] = [];
  const evidence: Evidence[] = [];

  for (const variable of Object.keys(normalBands) as MonitoredVariable[]) {
    const current = readingEvidence(readings, variable);
    const value = current.value!;
    const band = normalBands[variable];
    if (!outside(value, band)) continue;

    const direction = value > band.high ? "high" : "low";
    const deviation = direction === "high" ? value - band.high : band.low - value;
    const slope = trendPerMin(readings, variable);
    const trend =
      Math.abs(slope) < analysis.steadyPerMin[variable]
        ? "steady"
        : slope > 0
          ? "rising"
          : "falling";
    const id = `alert.${variable}`;
    const { label, unit } = VARIABLES[variable];

    evidence.push(current, {
      id,
      kind: "alert",
      label: `${label} ${direction} (normal ${band.low}–${band.high} ${unit})`,
      value: deviation,
      unit,
      t: current.t,
      formula: direction === "high" ? "value − high limit" : "low limit − value",
      inputIds: [current.id],
    });
    alerts.push({
      id,
      variable,
      severity:
        deviation > analysis.criticalBandFraction * (band.high - band.low)
          ? "critical"
          : "warning",
      direction,
      value,
      limit: { ...band },
      deviation,
      trend,
      trendPerMin: slope,
      startedAt: breachStart(readings, variable),
      evidenceIds: [current.id, id],
    });
  }

  alerts.sort((a, b) => a.startedAt - b.startedAt);
  return { alerts, evidence };
}
