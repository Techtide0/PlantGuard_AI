/**
 * Incident history in Supabase, over its REST API. Server-side only: it uses the
 * project's secret key, which must never reach a browser. Every call can fail,
 * and callers treat history as optional.
 */
import { z } from "zod";
import { incidentReportSchema, type IncidentReport } from "@/schemas/report";
import { summarizeReport } from "@/lib/report-summary";

const TABLE = "incident_reports";
/** The table keeps this many of the newest reports. */
export const KEEP_REPORTS = 200;
export const LIST_LIMIT = 20;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const historyEntrySchema = z.strictObject({
  id: z.string(),
  createdAt: z.string(),
  topCause: z.string().nullable(),
  topScore: z.number().nullable(),
  degraded: z.boolean(),
  criticalCount: z.number(),
  verifiedCount: z.number(),
  rejectedCount: z.number(),
});

export type HistoryEntry = z.infer<typeof historyEntrySchema>;

const rowSchema = z.object({
  id: z.string(),
  created_at: z.string(),
  top_cause: z.string().nullable(),
  top_score: z.coerce.number().nullable(),
  degraded: z.boolean(),
  critical_count: z.number(),
  verified_count: z.number(),
  rejected_count: z.number(),
});

export interface HistoryStore {
  save(report: IncidentReport): Promise<void>;
  list(limit?: number): Promise<HistoryEntry[]>;
  get(id: string): Promise<IncidentReport | null>;
}

export interface StoreOptions {
  url: string;
  secretKey: string;
  fetchImpl?: typeof fetch;
}

export function createHistoryStore({ url, secretKey, fetchImpl = fetch }: StoreOptions): HistoryStore {
  const base = `${url.replace(/\/+$/, "")}/rest/v1/${TABLE}`;
  // The new secret keys are not JWTs and go in `apikey` alone; legacy keys also need a bearer.
  const headers: Record<string, string> = {
    apikey: secretKey,
    ...(secretKey.startsWith("eyJ") ? { authorization: `Bearer ${secretKey}` } : {}),
  };
  const scrub = (text: string) => text.split(secretKey).join("[key]");

  async function call(path: string, init: RequestInit = {}): Promise<Response> {
    const response = await fetchImpl(`${base}${path}`, {
      ...init,
      headers: { ...headers, "content-type": "application/json", ...init.headers },
      cache: "no-store",
    });
    if (!response.ok) {
      const detail = scrub(await response.text().catch(() => ""));
      throw new Error(`Supabase returned HTTP ${response.status}: ${detail.slice(0, 200)}`);
    }
    return response;
  }

  return {
    async save(report) {
      const summary = summarizeReport(report);
      await call("", {
        method: "POST",
        headers: { prefer: "return=minimal" },
        body: JSON.stringify({
          id: report.id,
          created_at: report.createdAt,
          top_cause: summary.topIsPlausible ? summary.topCause : null,
          top_score: summary.topScore,
          degraded: report.degraded,
          critical_count: summary.critical,
          verified_count: summary.verified,
          rejected_count: summary.rejected,
          report,
        }),
      });

      // Keep the table small: drop everything older than the newest KEEP_REPORTS.
      const edge = await call(
        `?select=created_at&order=created_at.desc&offset=${KEEP_REPORTS}&limit=1`,
      );
      const [oldest] = z.array(z.object({ created_at: z.string() })).parse(await edge.json());
      if (oldest) {
        await call(`?created_at=lte.${encodeURIComponent(oldest.created_at)}`, {
          method: "DELETE",
          headers: { prefer: "return=minimal" },
        });
      }
    },

    async list(limit = LIST_LIMIT) {
      const columns =
        "id,created_at,top_cause,top_score,degraded,critical_count,verified_count,rejected_count";
      const response = await call(
        `?select=${columns}&order=created_at.desc&limit=${Math.min(Math.max(limit, 1), 50)}`,
      );
      return z
        .array(rowSchema)
        .parse(await response.json())
        .map((row) => ({
          id: row.id,
          createdAt: row.created_at,
          topCause: row.top_cause,
          topScore: row.top_score,
          degraded: row.degraded,
          criticalCount: row.critical_count,
          verifiedCount: row.verified_count,
          rejectedCount: row.rejected_count,
        }));
    },

    async get(id) {
      // Only a well-formed ID reaches the query string.
      if (!UUID.test(id)) return null;
      const response = await call(`?select=report&id=eq.${id}&limit=1`);
      const [row] = z.array(z.object({ report: z.unknown() })).parse(await response.json());
      return row ? incidentReportSchema.parse(row.report) : null;
    },
  };
}

/** A store from the environment, or undefined when Supabase is not configured. */
export function historyFromEnv(): HistoryStore | undefined {
  const url = process.env.SUPABASE_URL?.trim();
  const secretKey = process.env.SUPABASE_SECRET_KEY?.trim();
  return url && secretKey ? createHistoryStore({ url, secretKey }) : undefined;
}
