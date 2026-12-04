import { heatMargin } from "@/engineering/equations";
import { PLANT_CONFIG } from "@/engineering/plant-config";
import type { Reading } from "@/schemas/reading";
import { AlertIcon, CheckIcon } from "./icons";

const { normalBands, analysis } = PLANT_CONFIG;

type Tone = "good" | "critical" | "warn";
interface Status {
  tone: Tone;
  label: string;
  arrow?: "▲" | "▼";
}

const TONE = {
  good: "bg-good-bg text-good",
  critical: "bg-critical-bg text-critical",
  warn: "bg-warn-bg text-warn",
} as const;

function bandStatus(value: number, band: { low: number; high: number }): Status {
  const range = `normal ${band.low}–${band.high}`;
  if (value > band.high) return { tone: "critical", arrow: "▲", label: `High · ${range}` };
  if (value < band.low) return { tone: "critical", arrow: "▼", label: `Low · ${range}` };
  return { tone: "good", label: "Normal" };
}

function marginStatus(margin: number): Status {
  if (Math.abs(margin) <= analysis.heatMarginToleranceKJMin) {
    return { tone: "good", label: "Balanced" };
  }
  return margin < 0
    ? { tone: "critical", arrow: "▲", label: "Heating" }
    : { tone: "warn", arrow: "▼", label: "Cooling" };
}

export function StatTiles({ reading }: { reading: Reading }) {
  const margin = heatMargin(reading);
  const tiles: { label: string; value: string; unit: string; status: Status }[] = [
    {
      label: "Reactor temperature",
      value: reading.reactorTempC.toFixed(1),
      unit: "°C",
      status: bandStatus(reading.reactorTempC, normalBands.reactorTempC),
    },
    {
      label: "Pressure",
      value: reading.pressureBar.toFixed(2),
      unit: "bar",
      status: bandStatus(reading.pressureBar, normalBands.pressureBar),
    },
    {
      label: "Feed flow",
      value: reading.feedFlowLMin.toFixed(0),
      unit: "L/min",
      status: bandStatus(reading.feedFlowLMin, normalBands.feedFlowLMin),
    },
    {
      label: "Coolant flow",
      value: reading.coolantFlowLMin.toFixed(0),
      unit: "L/min",
      status: bandStatus(reading.coolantFlowLMin, normalBands.coolantFlowLMin),
    },
    {
      label: "Heat margin",
      value: Math.round(margin).toLocaleString("en-US").replace("-", "−"),
      unit: "kJ/min",
      status: marginStatus(margin),
    },
  ];

  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
      {tiles.map((t) => (
        <li
          key={t.label}
          className={`rounded-lg border bg-surface p-3.5 ${
            t.status.tone === "good" ? "border-edge" : "border-critical-edge"
          }`}
        >
          <div className="text-xs text-ink-2">{t.label}</div>
          <div className="mt-1 text-[28px] font-medium leading-tight">
            <span className="tabular-nums">{t.value}</span>{" "}
            <span className="text-sm font-normal text-ink-2">{t.unit}</span>
          </div>
          <div
            className={`mt-2 inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-1 text-[11.5px] font-medium ${TONE[t.status.tone]}`}
          >
            {t.status.arrow ? (
              <span aria-hidden className="text-[9px]">
                {t.status.arrow}
              </span>
            ) : t.status.tone === "good" ? (
              <CheckIcon size={12} />
            ) : (
              <AlertIcon size={12} />
            )}
            {t.status.label}
          </div>
        </li>
      ))}
    </ul>
  );
}
