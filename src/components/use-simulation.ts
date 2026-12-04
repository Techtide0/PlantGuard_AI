"use client";

import { useCallback, useEffect, useState } from "react";
import type { CauseId } from "@/schemas/claim";
import type { Reading } from "@/schemas/reading";
import { createSimulator, type Simulator } from "@/simulation/cstr";

/** Five minutes of normal operation before anything happens. */
const WARMUP_SAMPLES = 30;
/** Readings kept: two simulated hours. */
const MAX_READINGS = 720;
const TICK_MS = 250;
const SAMPLE_SEC = 10;

export const SPEEDS = [10, 30, 60, 120] as const;

export interface ActiveFault {
  id: CauseId;
  /** Simulated seconds when it began. */
  since: number;
}

function startRun(seed: number) {
  const sim = createSimulator({ seed });
  return { sim, readings: sim.advance(WARMUP_SAMPLES) };
}

/**
 * Runs the simulator in the browser. It is pure code with no server state, so
 * the server only ever sees the readings an investigation is given.
 */
export function useSimulation() {
  // A fixed first seed keeps server and client renders identical.
  const [initial] = useState(() => startRun(7));
  const [sim, setSim] = useState<Simulator>(initial.sim);
  const [readings, setReadings] = useState<Reading[]>(initial.readings);
  const [faults, setFaults] = useState<ActiveFault[]>([]);
  const [running, setRunning] = useState(true);
  const [speed, setSpeed] = useState<number>(30);

  useEffect(() => {
    if (!running) return;
    let owed = 0;
    const id = setInterval(() => {
      owed += (speed * TICK_MS) / 1000 / SAMPLE_SEC;
      const samples = Math.floor(owed);
      if (samples === 0) return;
      owed -= samples;
      const fresh = sim.advance(samples);
      setReadings((prev) => [...prev, ...fresh].slice(-MAX_READINGS));
    }, TICK_MS);
    return () => clearInterval(id);
  }, [running, speed, sim]);

  const inject = useCallback(
    (fault: CauseId) => {
      sim.inject(fault);
      setFaults(sim.faultOnsets());
    },
    [sim],
  );

  const clearFaults = useCallback(() => {
    sim.clearFaults();
    setFaults([]);
  }, [sim]);

  const reset = useCallback(() => {
    const next = startRun(Math.floor(Math.random() * 1_000_000));
    setSim(next.sim);
    setReadings(next.readings);
    setFaults([]);
  }, []);

  return { readings, faults, running, setRunning, speed, setSpeed, inject, clearFaults, reset };
}
