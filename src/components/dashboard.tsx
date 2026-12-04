"use client";

import { useMemo } from "react";
import { uaFor } from "@/engineering/design-basis";
import { heatMargin, inferredUA } from "@/engineering/equations";
import { PLANT_CONFIG } from "@/engineering/plant-config";
import { INVESTIGATION_WINDOW } from "@/lib/investigate-request";
import { CAUSE_LABELS } from "@/lib/labels";
import { formatClock } from "@/lib/report-markdown";
import type { CauseId } from "@/schemas/claim";
import { FAULTS } from "@/simulation/faults";
import {
  EyeOffIcon,
  InfoIcon,
  PauseIcon,
  PlayIcon,
  ResetIcon,
  SearchIcon,
  ShieldIcon,
} from "./icons";
import { HistoryPanel } from "./history-panel";
import { ReportSummaryCard } from "./report-summary-card";
import { StatTiles } from "./stat-tiles";
import { TimeChart } from "./time-chart";
import { TracePanel } from "./trace-panel";
import { useInvestigation } from "./use-investigation";
import { SPEEDS, useSimulation } from "./use-simulation";

const { normalBands, analysis } = PLANT_CONFIG;

const ghost =
  "inline-flex items-center gap-2 rounded-md px-3 py-1.5 text-sm text-ink-2 hover:bg-grid hover:text-ink";
const outlined =
  "inline-flex items-center gap-2 rounded-md border border-edge bg-surface px-3 py-1.5 text-sm hover:bg-grid";

const band = (b: { low: number; high: number }) => `band ${b.low}–${b.high}`;

export function Dashboard() {
  const sim = useSimulation();
  const investigation = useInvestigation();
  const { readings } = sim;
  const latest = readings[readings.length - 1];
  // The charts show what the agents will be given.
  const visible = useMemo(() => readings.slice(-INVESTIGATION_WINDOW), [readings]);

  const data = useMemo(
    () =>
      visible.map((r) => {
        const ua = inferredUA(r);
        return {
          min: r.t / 60,
          temp: r.reactorTempC,
          pressure: r.pressureBar,
          feed: r.feedFlowLMin,
          coolant: r.coolantFlowLMin,
          margin: heatMargin(r),
          ...(ua === null ? {} : { ua }),
          uaClean: uaFor(r.coolantFlowLMin),
        };
      }),
    [visible],
  );

  const uaReadout = useMemo(() => {
    const recent = data.slice(-analysis.currentSamples).flatMap((d) =>
      d.ua === undefined ? [] : [{ ua: d.ua, uaClean: d.uaClean }],
    );
    if (recent.length === 0) return "UA not available";
    const measured = recent.reduce((s, d) => s + d.ua, 0) / recent.length;
    const clean = recent.reduce((s, d) => s + d.uaClean, 0) / recent.length;
    const shortfall = 1 - measured / clean;
    return shortfall <= analysis.uaLossTolerance
      ? "lines overlap: jacket clean"
      : `${Math.round(shortfall * 100)}% below a clean jacket`;
  }, [data]);

  const faultText =
    sim.faults.length === 0
      ? "none"
      : sim.faults
          .map((f) => {
            const ramping = latest.t - f.since < FAULTS[f.id].rampMin * 60;
            return `${CAUSE_LABELS[f.id]}, ${ramping ? "ramping in" : "in effect"} since ${formatClock(f.since)}`;
          })
          .join("; ");

  return (
    <div>
      <header className="border-b border-edge bg-surface">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-6 py-4">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-navy text-navy-ink">
              <ShieldIcon size={20} />
            </span>
            <div>
              <h1 className="text-xl font-semibold leading-tight">PlantGuard AI</h1>
              <p className="text-sm text-ink-2">
                Simulated jacketed reactor. Faults are injected, agents investigate, a verifier
                checks every claim.
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-2 rounded-full border border-warn-edge bg-warn-bg px-4 py-1.5 text-sm text-warn">
            <InfoIcon size={14} />
            Simulation and decision support only. No equipment is controlled.
          </span>
        </div>
      </header>

      <section aria-label="Simulation controls" className="border-b border-edge bg-surface">
        <div className="mx-auto max-w-[1440px] px-6 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className={outlined}
              onClick={() => sim.setRunning(!sim.running)}
              aria-pressed={sim.running}
            >
              {sim.running ? <PauseIcon size={14} /> : <PlayIcon size={14} />}
              {sim.running ? "Pause" : "Resume"}
            </button>
            <label className="flex items-center gap-2 text-sm text-ink-2">
              Speed
              <select
                value={sim.speed}
                onChange={(e) => sim.setSpeed(Number(e.target.value))}
                className="rounded-md border border-edge bg-surface px-2 py-1.5 text-sm text-ink"
              >
                {SPEEDS.map((s) => (
                  <option key={s} value={s}>
                    {s}×
                  </option>
                ))}
              </select>
            </label>
            <span className="px-1 font-mono text-sm text-ink-2" aria-label="Simulated time">
              t = {formatClock(latest.t)}
            </span>

            <span className="ml-3 text-xs font-medium uppercase tracking-wider text-ink-2">
              Inject fault
            </span>
            {(Object.keys(FAULTS) as CauseId[]).map((id) => {
              const [code, ...rest] = FAULTS[id].label.split(" ");
              const active = sim.faults.some((f) => f.id === id);
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => !active && sim.inject(id)}
                  className={`inline-flex items-center gap-2 rounded-md border px-3 py-1.5 text-sm ${
                    active
                      ? "border-warn-edge bg-warn-bg text-warn"
                      : "border-edge bg-surface hover:bg-grid"
                  }`}
                >
                  <span className="font-mono text-xs font-semibold">{code}</span>
                  {rest.join(" ")}
                  {active && (
                    <span className="rounded bg-[#9a2b12] px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-white">
                      ACTIVE
                    </span>
                  )}
                </button>
              );
            })}
            <button type="button" className={ghost} onClick={sim.clearFaults}>
              Clear faults
            </button>
            <button type="button" className={ghost} onClick={sim.reset}>
              <ResetIcon size={14} /> Reset
            </button>

            <button
              type="button"
              className="ml-auto inline-flex items-center gap-2 rounded-md bg-accent-solid px-5 py-2 text-sm font-semibold text-on-accent hover:opacity-90 disabled:opacity-60"
              onClick={() => investigation.run(readings)}
              disabled={investigation.status === "running"}
            >
              <SearchIcon size={15} />
              {investigation.status === "running" ? "Investigating…" : "Investigate"}
            </button>
          </div>
          <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-2">
            <span className="flex items-center gap-1.5 font-semibold text-ink">
              <EyeOffIcon size={14} /> Active faults (hidden from the agents):
            </span>
            <span>{faultText}</span>
            <span>The investigation uses the latest 15 simulated minutes of readings.</span>
          </p>
        </div>
      </section>

      <main className="mx-auto grid max-w-[1440px] gap-6 px-6 py-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0 space-y-4">
          <StatTiles reading={latest} />

          <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
            <TimeChart
              title="Reactor temperature"
              unit="°C"
              data={data}
              band={normalBands.reactorTempC}
              readout={`${latest.reactorTempC.toFixed(1)} · ${band(normalBands.reactorTempC)}`}
              series={[{ key: "temp", label: "Temperature", color: "var(--series-1)" }]}
            />
            <TimeChart
              title="Pressure"
              unit="bar"
              data={data}
              band={normalBands.pressureBar}
              decimals={2}
              readout={`${latest.pressureBar.toFixed(2)} · ${band(normalBands.pressureBar)}`}
              series={[{ key: "pressure", label: "Pressure", color: "var(--series-1)" }]}
            />
            <TimeChart
              title="Heat margin"
              unit="kJ/min"
              data={data}
              decimals={0}
              zeroLine
              readout={`${Math.round(heatMargin(latest)).toLocaleString("en-US").replace("-", "−")} · zero line`}
              series={[{ key: "margin", label: "Removal − generation", color: "var(--series-1)" }]}
            />
            <TimeChart
              title="Feed flow"
              unit="L/min"
              data={data}
              band={normalBands.feedFlowLMin}
              readout={`${latest.feedFlowLMin.toFixed(0)} · ${band(normalBands.feedFlowLMin)}`}
              series={[{ key: "feed", label: "Feed flow", color: "var(--series-1)" }]}
            />
            <TimeChart
              title="Coolant flow"
              unit="L/min"
              data={data}
              band={normalBands.coolantFlowLMin}
              readout={`${latest.coolantFlowLMin.toFixed(0)} · ${band(normalBands.coolantFlowLMin)}`}
              series={[{ key: "coolant", label: "Coolant flow", color: "var(--series-1)" }]}
            />
            <TimeChart
              title="Heat transfer (UA)"
              unit="kJ/(min·K)"
              data={data}
              decimals={0}
              readout={uaReadout}
              series={[
                { key: "ua", label: "Measured", color: "var(--series-1)" },
                {
                  key: "uaClean",
                  label: "Clean jacket at this flow",
                  color: "var(--series-2)",
                  dashed: true,
                },
              ]}
            />
          </div>

          <details className="rounded-lg border border-edge bg-surface p-4">
            <summary className="cursor-pointer text-sm">
              <span className="font-semibold">Readings table</span>
              <span className="text-ink-2"> · last 12 readings, the data behind the charts</span>
            </summary>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-xs tabular-nums">
                <thead className="text-ink-2">
                  <tr>
                    {["Time", "Temp °C", "Pressure bar", "Feed L/min", "Coolant L/min", "Heat margin kJ/min"].map(
                      (h) => (
                        <th key={h} className="py-1 pr-3 font-medium">
                          {h}
                        </th>
                      ),
                    )}
                  </tr>
                </thead>
                <tbody className="font-mono">
                  {readings
                    .slice(-12)
                    .reverse()
                    .map((r) => (
                      <tr key={r.t} className="border-t border-edge">
                        <td className="py-1 pr-3">{formatClock(r.t)}</td>
                        <td className="py-1 pr-3">{r.reactorTempC.toFixed(1)}</td>
                        <td className="py-1 pr-3">{r.pressureBar.toFixed(2)}</td>
                        <td className="py-1 pr-3">{r.feedFlowLMin.toFixed(0)}</td>
                        <td className="py-1 pr-3">{r.coolantFlowLMin.toFixed(0)}</td>
                        <td className="py-1 pr-3">{Math.round(heatMargin(r))}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </details>
        </div>

        <aside className="min-w-0 space-y-4">
          <TracePanel state={investigation} />
          {investigation.report ? (
            <ReportSummaryCard report={investigation.report} />
          ) : (
            <section className="rounded-lg border border-edge bg-surface p-5 text-sm text-ink-2">
              The incident report appears here once the investigation finishes.
            </section>
          )}
          <HistoryPanel refreshKey={investigation.report?.id ?? null} />
        </aside>
      </main>
    </div>
  );
}
