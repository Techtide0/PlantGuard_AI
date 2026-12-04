let snapshot: string | null = null;
const listeners = new Set<() => void>();

export function getReportSnapshot() {
  return snapshot;
}

export function subscribeToReport(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function publishReport(serialized: string) {
  snapshot = serialized;
  for (const listener of listeners) listener();
}
