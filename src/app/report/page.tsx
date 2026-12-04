"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { ArrowLeftIcon, DownloadIcon, PrinterIcon } from "@/components/icons";
import { ReportView } from "@/components/report-view";
import { LAST_REPORT_KEY } from "@/components/use-investigation";
import { downloadJson, downloadMarkdown } from "@/lib/download";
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

const toolbarButton =
  "inline-flex items-center gap-2 rounded-md border border-edge bg-surface px-3 py-1.5 text-sm hover:bg-grid";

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
    <main className="mx-auto max-w-[900px] px-4 py-6 sm:px-6">
      <nav className="no-print mb-4 flex flex-wrap items-center justify-between gap-3 text-sm">
        <Link href="/" className="inline-flex items-center gap-2 text-accent hover:underline">
          <ArrowLeftIcon size={14} /> Back to the plant
        </Link>
        {report && (
          <div className="flex flex-wrap gap-2">
            <button type="button" className={toolbarButton} onClick={() => downloadMarkdown(report)}>
              <DownloadIcon size={14} /> Markdown
            </button>
            <button type="button" className={toolbarButton} onClick={() => downloadJson(report)}>
              <DownloadIcon size={14} /> JSON
            </button>
            <button type="button" className={toolbarButton} onClick={() => window.print()}>
              <PrinterIcon size={14} /> Print or save as PDF
            </button>
          </div>
        )}
      </nav>
      {report ? (
        <ReportView report={report} />
      ) : (
        <p className="rounded-lg border border-edge bg-surface p-5 text-sm text-ink-2">
          No report yet. Run an investigation from the plant dashboard first.
        </p>
      )}
    </main>
  );
}
