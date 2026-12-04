"use client";

import { useCallback, useRef, useState } from "react";
import { INVESTIGATION_WINDOW } from "@/lib/investigate-request";
import { parseEvents } from "@/lib/sse";
import { agentResultSchema, type AgentResult } from "@/schemas/agent";
import type { Reading } from "@/schemas/reading";
import { incidentReportSchema, type IncidentReport } from "@/schemas/report";

export const LAST_REPORT_KEY = "plantguard:lastReport";

export interface InvestigationState {
  status: "idle" | "running" | "done" | "error";
  trace: AgentResult[];
  report: IncidentReport | null;
  error: string | null;
}

const IDLE: InvestigationState = { status: "idle", trace: [], report: null, error: null };

export function useInvestigation() {
  const [state, setState] = useState<InvestigationState>(IDLE);
  const abortRef = useRef<AbortController | null>(null);

  const run = useCallback(async (readings: Reading[]) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setState({ ...IDLE, status: "running" });

    const fail = (error: string) => setState((s) => ({ ...s, status: "error", error }));

    try {
      const response = await fetch("/api/investigate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ readings: readings.slice(-INVESTIGATION_WINDOW) }),
        signal: controller.signal,
      });
      if (!response.ok || !response.body) {
        return fail(`The investigation could not start (HTTP ${response.status}).`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let finished = false;

      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parsed = parseEvents(buffer);
        buffer = parsed.rest;

        for (const { event, data } of parsed.events) {
          if (event === "trace") {
            const step = agentResultSchema.parse(data);
            setState((s) => ({ ...s, trace: [...s.trace, step] }));
          } else if (event === "report") {
            const report = incidentReportSchema.parse(data);
            finished = true;
            setState((s) => ({ ...s, status: "done", report }));
            try {
              localStorage.setItem(LAST_REPORT_KEY, JSON.stringify(report));
            } catch {
              // Storage can be blocked; the report is still on screen.
            }
          } else if (event === "error") {
            finished = true;
            fail((data as { message?: string }).message ?? "The investigation failed.");
          }
        }
      }
      if (!finished) fail("The connection closed before the report arrived.");
    } catch (error) {
      if (controller.signal.aborted) return;
      fail(error instanceof Error ? error.message : "The investigation failed.");
    }
  }, []);

  const reset = useCallback(() => {
    abortRef.current?.abort();
    setState(IDLE);
  }, []);

  return { ...state, run, reset };
}
