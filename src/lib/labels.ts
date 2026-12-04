import type { CauseId } from "@/schemas/claim";

export const CAUSE_LABELS: Record<CauseId, string> = {
  cooling_pump_degradation: "Cooling pump degradation",
  jacket_fouling: "Jacket fouling",
  feed_surge: "Feed surge",
};

export const AGENT_LABELS = {
  monitoring: "Monitoring",
  engineering: "Engineering",
  knowledge: "Knowledge",
  diagnosis: "Diagnosis",
  verification: "Verification",
} as const;

export const STATUS_DISPLAY = {
  ok: { icon: "✓", label: "OK", className: "text-good" },
  degraded: { icon: "!", label: "Degraded", className: "text-warn" },
  failed: { icon: "✕", label: "Failed", className: "text-critical" },
} as const;

export const LEVEL_DISPLAY = {
  critical: { icon: "✕", label: "Critical", className: "text-critical" },
  warning: { icon: "!", label: "Warning", className: "text-warn" },
  info: { icon: "i", label: "Info", className: "text-ink-2" },
} as const;
