/**
 * Caps how often a visitor can trigger model calls, and how many run at once,
 * so a public deployment cannot drain the Gemini quota. In memory, so each
 * server instance keeps its own count: a safeguard, not a hard guarantee.
 */
export interface BudgetOptions {
  /** Model-backed investigations allowed per visitor in the window. */
  perVisitor: number;
  windowMs: number;
  /** Model-backed investigations allowed to run at the same time. */
  concurrent: number;
}

export type Grant = { granted: true; release: () => void } | { granted: false };

export function createModelBudget({ perVisitor, windowMs, concurrent }: BudgetOptions) {
  const recent = new Map<string, number[]>();
  let running = 0;

  return {
    acquire(visitor: string, now = Date.now()): Grant {
      const times = (recent.get(visitor) ?? []).filter((t) => now - t < windowMs);
      if (times.length >= perVisitor || running >= concurrent) {
        recent.set(visitor, times);
        return { granted: false };
      }
      times.push(now);
      recent.set(visitor, times);
      running++;
      let released = false;
      return {
        granted: true,
        release: () => {
          if (!released) {
            released = true;
            running--;
          }
        },
      };
    },
    /** Forgets visitors with no recent requests. */
    prune(now = Date.now()) {
      for (const [visitor, times] of recent) {
        if (times.every((t) => now - t >= windowMs)) recent.delete(visitor);
      }
    },
  };
}

/** Shared by the investigation route. */
export const modelBudget = createModelBudget({ perVisitor: 6, windowMs: 60_000, concurrent: 4 });
