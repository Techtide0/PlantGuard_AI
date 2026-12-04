"use client";

import { useSyncExternalStore } from "react";
import { ReportScreen } from "@/components/report-screen";
import { LAST_REPORT_KEY } from "@/components/use-investigation";
import { getReportSnapshot, subscribeToReport } from "@/lib/report-store";
import { incidentReportSchema } from "@/schemas/report";

/** The raw stored string. Reading is stable between renders, so it is a valid snapshot. */
const readStored = () => {
  const inMemory = getReportSnapshot();
  if (inMemory !== null) return inMemory;
  try {
    return localStorage.getItem(LAST_REPORT_KEY);
  } catch {
    return null;
  }
};

/** The report from this browser's latest investigation. */
export default function ReportPage() {
  const stored = useSyncExternalStore(subscribeToReport, readStored, () => null);

  let report = null;
  if (stored) {
    try {
      report = incidentReportSchema.parse(JSON.parse(stored));
    } catch {
      report = null;
    }
  }

  return (
    <ReportScreen
      report={report}
      message="No report yet. Run an investigation from the plant dashboard first."
    />
  );
}
