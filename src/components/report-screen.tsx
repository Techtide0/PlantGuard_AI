"use client";

import Link from "next/link";
import { downloadJson, downloadMarkdown } from "@/lib/download";
import type { IncidentReport } from "@/schemas/report";
import { ArrowLeftIcon, DownloadIcon, PrinterIcon } from "./icons";
import { ReportView } from "./report-view";

const toolbarButton =
  "inline-flex items-center gap-2 rounded-md border border-edge bg-surface px-3 py-1.5 text-sm hover:bg-grid";

/** The full-page report: a toolbar, then the report or a message in its place. */
export function ReportScreen({
  report,
  message,
}: {
  report: IncidentReport | null;
  message: string;
}) {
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
        <p className="rounded-lg border border-edge bg-surface p-5 text-sm text-ink-2">{message}</p>
      )}
    </main>
  );
}
