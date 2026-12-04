"use client";

import { useEffect, useState } from "react";
import { incidentReportSchema, type IncidentReport } from "@/schemas/report";
import { ReportScreen } from "./report-screen";

type State =
  | { status: "loading" }
  | { status: "ready"; report: IncidentReport }
  | { status: "missing" | "error" };

/** A report saved in the shared history, loaded by its ID. */
export function SavedReport({ id }: { id: string }) {
  const [state, setState] = useState<State>({ status: "loading" });

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/history/${encodeURIComponent(id)}`, { signal: controller.signal })
      .then(async (response) => {
        if (response.status === 404) return setState({ status: "missing" });
        if (!response.ok) return setState({ status: "error" });
        const report = incidentReportSchema.parse(await response.json());
        setState({ status: "ready", report });
      })
      .catch(() => {
        if (!controller.signal.aborted) setState({ status: "error" });
      });
    return () => controller.abort();
  }, [id]);

  return (
    <ReportScreen
      report={state.status === "ready" ? state.report : null}
      message={
        state.status === "loading"
          ? "Loading the report…"
          : state.status === "missing"
            ? "That report was not found. It may be older than the history keeps."
            : "The report could not be loaded. Try again in a moment."
      }
    />
  );
}
