import type { IncidentReport } from "@/schemas/report";
import { reportToMarkdown } from "./report-markdown";

function save(filename: string, type: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export const downloadMarkdown = (report: IncidentReport) =>
  save("plantguard-report.md", "text/markdown", reportToMarkdown(report));

export const downloadJson = (report: IncidentReport) =>
  save("plantguard-report.json", "application/json", JSON.stringify(report, null, 2));
