import { describe, expect, it, vi } from "vitest";
import { investigate } from "@/orchestration/orchestrator";
import { createSimulator } from "@/simulation/cstr";
import { createHistoryStore, KEEP_REPORTS } from "./store";

const SECRET = "sb_secret_test-key-123";
const URL = "https://example.supabase.co";

const readings = (() => {
  const sim = createSimulator({ seed: 1 });
  const before = sim.advance(30);
  sim.inject("cooling_pump_degradation");
  return [...before, ...sim.advance(60)];
})();

type Call = { url: string; init: RequestInit };

/** Replies to each call in order, and records what was sent. */
function fakeSupabase(...replies: (Response | (() => Response))[]) {
  const calls: Call[] = [];
  const fetchImpl = vi.fn(async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    const next = replies.shift() ?? new Response("[]");
    return typeof next === "function" ? next() : next;
  }) as unknown as typeof fetch;
  return { fetchImpl, calls };
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const headersOf = (call: Call) => call.init.headers as Record<string, string>;

describe("history store", () => {
  it("saves a report with its summary columns and the secret key in apikey only", async () => {
    const report = await investigate(readings);
    const { fetchImpl, calls } = fakeSupabase(new Response(null, { status: 201 }), json([]));
    await createHistoryStore({ url: URL, secretKey: SECRET, fetchImpl }).save(report);

    const [insert] = calls;
    expect(insert.url).toBe(`${URL}/rest/v1/incident_reports`);
    expect(insert.init.method).toBe("POST");
    expect(headersOf(insert).apikey).toBe(SECRET);
    expect(headersOf(insert).authorization).toBeUndefined();
    expect(insert.url).not.toContain(SECRET);

    const row = JSON.parse(insert.init.body as string);
    expect(row).toMatchObject({
      id: report.id,
      top_cause: "Cooling pump degradation",
      degraded: report.degraded,
      critical_count: 4,
      rejected_count: 0,
    });
    expect(row.verified_count).toBeGreaterThan(0);
    expect(row.report.id).toBe(report.id);
  });

  it("sends a bearer token as well for a legacy JWT key", async () => {
    const jwt = "eyJhbGciOiJIUzI1NiJ9.payload.signature";
    const { fetchImpl, calls } = fakeSupabase(json([]));
    await createHistoryStore({ url: URL, secretKey: jwt, fetchImpl }).list();
    expect(headersOf(calls[0]).authorization).toBe(`Bearer ${jwt}`);
  });

  it("prunes reports older than the newest KEEP_REPORTS", async () => {
    const report = await investigate(readings);
    const cutoff = "2026-12-01T10:00:00+00:00";
    const { fetchImpl, calls } = fakeSupabase(
      new Response(null, { status: 201 }),
      json([{ created_at: cutoff }]),
      new Response(null, { status: 204 }),
    );
    await createHistoryStore({ url: URL, secretKey: SECRET, fetchImpl }).save(report);

    expect(calls[1].url).toContain(`offset=${KEEP_REPORTS}`);
    expect(calls[2].init.method).toBe("DELETE");
    expect(calls[2].url).toContain(`created_at=lte.${encodeURIComponent(cutoff)}`);
  });

  it("does not delete anything while under the limit", async () => {
    const report = await investigate(readings);
    const { fetchImpl, calls } = fakeSupabase(new Response(null, { status: 201 }), json([]));
    await createHistoryStore({ url: URL, secretKey: SECRET, fetchImpl }).save(report);
    expect(calls).toHaveLength(2);
  });

  it("lists entries newest first, mapped to camelCase", async () => {
    const { fetchImpl, calls } = fakeSupabase(
      json([
        {
          id: "a",
          created_at: "2026-12-04T10:00:00+00:00",
          top_cause: "Feed surge",
          top_score: "1.00",
          degraded: true,
          critical_count: 4,
          verified_count: 6,
          rejected_count: 1,
        },
      ]),
    );
    const entries = await createHistoryStore({ url: URL, secretKey: SECRET, fetchImpl }).list(5);
    expect(calls[0].url).toContain("order=created_at.desc");
    expect(calls[0].url).toContain("limit=5");
    expect(entries).toEqual([
      {
        id: "a",
        createdAt: "2026-12-04T10:00:00+00:00",
        topCause: "Feed surge",
        topScore: 1,
        degraded: true,
        criticalCount: 4,
        verifiedCount: 6,
        rejectedCount: 1,
      },
    ]);
  });

  it("returns a saved report only after validating it", async () => {
    const report = await investigate(readings);
    const { fetchImpl } = fakeSupabase(json([{ report }]), json([{ report: { id: "nope" } }]));
    const store = createHistoryStore({ url: URL, secretKey: SECRET, fetchImpl });
    expect((await store.get(report.id))?.id).toBe(report.id);
    await expect(store.get(report.id)).rejects.toThrow();
  });

  it("returns null for an unknown ID and never queries with a malformed one", async () => {
    const { fetchImpl, calls } = fakeSupabase(json([]));
    const store = createHistoryStore({ url: URL, secretKey: SECRET, fetchImpl });
    expect(await store.get("../../auth/users?select=*")).toBeNull();
    expect(await store.get("not-a-uuid")).toBeNull();
    expect(calls).toHaveLength(0);
    expect(await store.get("3f2b8c1e-5d4a-4b7e-9c10-0a1b2c3d4e5f")).toBeNull();
    expect(calls).toHaveLength(1);
  });

  it("reports failures without leaking the key", async () => {
    const { fetchImpl } = fakeSupabase(json({ message: `bad key ${SECRET}` }, 401));
    const error = await createHistoryStore({ url: URL, secretKey: SECRET, fetchImpl })
      .list()
      .catch((e: Error) => e);
    expect((error as Error).message).toContain("401");
    expect((error as Error).message).not.toContain(SECRET);
  });
});
