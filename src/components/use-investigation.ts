"use client";

import { useCallback, useRef, useState } from "react";
import { INVESTIGATION_WINDOW } from "@/lib/investigate-request";
import { publishReport } from "@/lib/report-store";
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

export async function consumeInvestigationStream(
  body: ReadableStream<Uint8Array>,
  isCurrent: () => boolean,
  onTrace: (step: AgentResult) => void,
  onReport: (report: IncidentReport) => void,
  onError: (message: string) => void,
) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let finished = false;

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (!isCurrent()) return;
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const parsed = parseEvents(buffer);
      buffer = parsed.rest;

      for (const { event, data } of parsed.events) {
        if (event === "trace") {
          onTrace(agentResultSchema.parse(data));
        } else if (event === "report") {
          const report = incidentReportSchema.parse(data);
          if (!isCurrent()) return;
          finished = true;
          onReport(report);
          return;
        } else if (event === "error") {
          finished = true;
          onError((data as { message?: string }).message ?? "The investigation failed.");
          return;
        }
      }
    }
    if (!finished && isCurrent()) onError("The connection closed before the report arrived.");
  } finally {
    reader.releaseLock();
  }
}

export function useInvestigation() {
  const [state, setState] = useState<InvestigationState>(IDLE);
  const abortRef = useRef<AbortController | null>(null);

  const run = useCallback(async (readings: Reading[]) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const isCurrent = () =>
      abortRef.current === controller && !controller.signal.aborted;
    setState({ ...IDLE, status: "running" });

    const fail = (error: string) => setState((s) => ({ ...s, status: "error", error }));

    try {
      const response = await fetch("/api/investigate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ readings: readings.slice(-INVESTIGATION_WINDOW) }),
        signal: controller.signal,
      });
      if (!isCurrent()) return;
      if (!response.ok || !response.body) {
        return fail(`The investigation could not start (HTTP ${response.status}).`);
      }

      await consumeInvestigationStream(
        response.body,
        isCurrent,
        (step) => setState((s) => ({ ...s, trace: [...s.trace, step] })),
        (report) => {
          setState((s) => ({ ...s, status: "done", report }));
          const serialized = JSON.stringify(report);
          publishReport(serialized);
          try {
            localStorage.setItem(LAST_REPORT_KEY, serialized);
          } catch {
            // Storage can be blocked; the report is still available in memory.
          }
        },
        fail,
      );
    } catch (error) {
      if (!isCurrent()) return;
      fail(error instanceof Error ? error.message : "The investigation failed.");
    }
  }, []);

  const reset = useCallback(() => {
    abortRef.current?.abort();
    setState(IDLE);
  }, []);

  return { ...state, run, reset };
}
