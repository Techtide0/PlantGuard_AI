"use client";

import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export interface ChartSeries {
  key: string;
  label: string;
  color: "var(--series-1)" | "var(--series-2)";
  dashed?: boolean;
}

interface Props {
  title: string;
  unit: string;
  data: Record<string, number>[];
  series: ChartSeries[];
  /** Normal operating band from the plant config. */
  band?: { low: number; high: number };
  /** Draws a dashed reference line at zero. */
  zeroLine?: boolean;
  decimals?: number;
  /** Short mono text at the top right, e.g. the latest value and the band. */
  readout: string;
}

const TICK_MINUTES = 5;
const tick = { fill: "var(--ink-2)", fontSize: 10, fontFamily: "var(--font-geist-mono)" };

const clock = (minutes: number) => {
  const total = Math.round(minutes * 60);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
};

/** The nearest of 1, 2, 5 times a power of ten. */
function niceStep(raw: number): number {
  const power = 10 ** Math.floor(Math.log10(raw));
  const unit = raw / power;
  return (unit < 1.5 ? 1 : unit < 3.5 ? 2 : unit < 7.5 ? 5 : 10) * power;
}

interface TooltipProps {
  active?: boolean;
  payload?: { dataKey: string; value: number }[];
  label?: number;
  series: ChartSeries[];
  unit: string;
  decimals: number;
}

function ChartTooltip({ active, payload, label, series, unit, decimals }: TooltipProps) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-md border border-edge bg-surface px-3 py-2 text-xs shadow-lg">
      <div className="mb-1 font-mono text-ink-2">t = {clock(label ?? 0)}</div>
      {series.map((s) => {
        const value = payload.find((p) => p.dataKey === s.key)?.value;
        return (
          <div key={s.key} className="flex items-center gap-2">
            <span aria-hidden className="inline-block h-0.5 w-3" style={{ background: s.color }} />
            <span className="font-semibold tabular-nums">
              {value === undefined ? "–" : value.toFixed(decimals)} {unit}
            </span>
            {series.length > 1 && <span className="text-ink-2">{s.label}</span>}
          </div>
        );
      })}
    </div>
  );
}

export function TimeChart({ title, unit, data, series, band, zeroLine, decimals = 1, readout }: Props) {
  // Axis ends and ticks land on round numbers, and only the ends are labelled.
  const values = data.flatMap((d) => series.map((s) => d[s.key]).filter(Number.isFinite));
  const floor = Math.min(...values, band?.low ?? Infinity, zeroLine ? 0 : Infinity);
  const ceiling = Math.max(...values, band?.high ?? -Infinity, zeroLine ? 0 : -Infinity);
  const hasRange = Number.isFinite(floor) && Number.isFinite(ceiling) && ceiling > floor;
  const step = hasRange ? niceStep((ceiling - floor) / 4) : 1;
  const yMin = hasRange ? Math.floor(floor / step) * step : 0;
  const yMax = hasRange ? Math.ceil(ceiling / step) * step : 1;

  const first = data[0]?.min ?? 0;
  const last = data[data.length - 1]?.min ?? 1;
  const xTicks: number[] = [];
  for (let t = Math.ceil(first / TICK_MINUTES) * TICK_MINUTES; t <= last; t += TICK_MINUTES) {
    xTicks.push(t);
  }

  return (
    <figure className="rounded-lg border border-edge bg-surface p-4">
      <figcaption className="flex items-start justify-between gap-3">
        <span className="text-sm font-semibold">
          {title} <span className="font-normal text-ink-2">({unit})</span>
        </span>
        <span className="text-right font-mono text-[11px] text-ink-2">{readout}</span>
      </figcaption>
      {series.length > 1 && (
        <div className="mt-1 flex flex-wrap gap-x-4 text-xs text-ink-2">
          {series.map((s) => (
            <span key={s.key} className="flex items-center gap-1.5">
              <span
                aria-hidden
                className="inline-block w-4 border-t-2"
                style={{ borderColor: s.color, borderStyle: s.dashed ? "dashed" : "solid" }}
              />
              {s.label}
            </span>
          ))}
        </div>
      )}
      <div className="mt-2 h-44" role="img" aria-label={`${title} over time. ${readout}`}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 6, right: 6, bottom: 0, left: 0 }}>
            <CartesianGrid stroke="var(--grid)" horizontal={false} verticalValues={xTicks} />
            {band && (
              <ReferenceArea y1={band.low} y2={band.high} fill="var(--band)" fillOpacity={1} />
            )}
            {zeroLine && <ReferenceLine y={0} stroke="var(--axis)" strokeDasharray="4 3" />}
            <XAxis
              dataKey="min"
              type="number"
              domain={[first, last]}
              ticks={xTicks}
              tickFormatter={clock}
              tick={tick}
              stroke="var(--axis)"
              tickLine={false}
            />
            <YAxis
              width={42}
              tick={tick}
              stroke="var(--axis)"
              tickLine={false}
              axisLine={false}
              domain={[yMin, yMax]}
              ticks={[yMin, yMax]}
              interval={0}
              tickFormatter={(v: number) => String(Math.round(v * 100) / 100).replace("-", "−")}
            />
            <Tooltip
              content={<ChartTooltip series={series} unit={unit} decimals={decimals} />}
              cursor={{ stroke: "var(--axis)" }}
            />
            {series.map((s) => (
              <Line
                key={s.key}
                dataKey={s.key}
                stroke={s.color}
                strokeWidth={2}
                strokeDasharray={s.dashed ? "5 4" : undefined}
                dot={false}
                activeDot={{ r: 4, stroke: "var(--surface)", strokeWidth: 2 }}
                isAnimationActive={false}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </figure>
  );
}
