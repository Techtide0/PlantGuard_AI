import { describe, expect, it, vi } from "vitest";
import type { Claim } from "@/schemas/claim";
import { investigate } from "@/orchestration/orchestrator";
import { createSimulator } from "@/simulation/cstr";
import { createGeminiDiagnoser } from "./diagnosis";
import { createGeminiClient, type GeminiClient } from "./gemini";
import { createGeminiReviewer } from "./review";

const KEY = "test-key-123";
const ok = (payload: unknown) =>
  new Response(
    JSON.stringify({
      candidates: [
        { finishReason: "STOP", content: { parts: [{ text: JSON.stringify(payload) }] } },
      ],
    }),
  );
const request = { system: "s", prompt: "p", schema: { type: "object" } };

describe("gemini client", () => {
  it("sends the key in a header, never in the URL", async () => {
    const fetchImpl = vi.fn(async () => ok({ a: 1 }));
    const client = createGeminiClient({ apiKey: KEY, fetchImpl, cache: new Map() });
    expect(await client.generateJson(request)).toEqual({ a: 1 });

    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).not.toContain(KEY);
    expect((init.headers as Record<string, string>)["x-goog-api-key"]).toBe(KEY);
    const config = JSON.parse(init.body as string).generationConfig;
    expect(config.responseMimeType).toBe("application/json");
    expect(config.thinkingConfig).toEqual({ thinkingLevel: "minimal" });
  });

  it("omits the thinking setting when asked", async () => {
    const fetchImpl = vi.fn(async () => ok({}));
    const client = createGeminiClient({ apiKey: KEY, fetchImpl, cache: new Map(), thinkingLevel: null });
    await client.generateJson(request);
    const [, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(init.body as string).generationConfig.thinkingConfig).toBeUndefined();
  });

  it("serves a repeated request from the cache", async () => {
    const fetchImpl = vi.fn(async () => ok({ a: 1 }));
    const client = createGeminiClient({ apiKey: KEY, fetchImpl, cache: new Map() });
    await client.generateJson(request);
    await client.generateJson(request);
    await client.generateJson({ ...request, prompt: "different" });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("retries once when Google is overloaded", async () => {
    const first = new Response("{}", { status: 503 });
    const firstCancel = vi.spyOn(first.body!, "cancel");
    const final = ok({ a: 1 });
    const finalCancel = vi.spyOn(final.body!, "cancel");
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(first)
      .mockResolvedValueOnce(final);
    const client = createGeminiClient({ apiKey: KEY, fetchImpl, cache: new Map(), retryDelayMs: 0 });
    expect(await client.generateJson(request)).toEqual({ a: 1 });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(firstCancel).toHaveBeenCalledOnce();
    expect(finalCancel).not.toHaveBeenCalled();
  });

  it("preserves the configured delay before retrying", async () => {
    vi.useFakeTimers();
    try {
      const fetchImpl = vi
        .fn()
        .mockResolvedValueOnce(new Response("{}", { status: 503 }))
        .mockResolvedValueOnce(ok({ a: 1 }));
      const client = createGeminiClient({
        apiKey: KEY,
        fetchImpl,
        cache: new Map(),
        retryDelayMs: 1000,
      });
      const pending = client.generateJson(request);

      await vi.advanceTimersByTimeAsync(999);
      expect(fetchImpl).toHaveBeenCalledOnce();
      await vi.advanceTimersByTimeAsync(1);

      await expect(pending).resolves.toEqual({ a: 1 });
      expect(fetchImpl).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("cancels the retry wait when the request is aborted", async () => {
    const fetchImpl = vi.fn(async () => new Response("{}", { status: 503 }));
    const client = createGeminiClient({
      apiKey: KEY,
      fetchImpl,
      cache: new Map(),
      retryDelayMs: 60_000,
    });
    const controller = new AbortController();
    const pending = client.generateJson({ ...request, signal: controller.signal });

    await vi.waitFor(() => expect(fetchImpl).toHaveBeenCalledOnce());
    controller.abort();

    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
    expect(fetchImpl).toHaveBeenCalledOnce();
  });

  it("gives up after one retry, and does not retry a rate limit", async () => {
    const overloaded = vi.fn(async () => new Response("{}", { status: 503 }));
    const limited = vi.fn(async () => new Response("{}", { status: 429 }));
    const make = (fetchImpl: typeof fetch) =>
      createGeminiClient({ apiKey: KEY, fetchImpl, cache: new Map(), retryDelayMs: 0 });
    await expect(make(overloaded).generateJson(request)).rejects.toThrow("503");
    await expect(make(limited).generateJson(request)).rejects.toThrow("429");
    expect(overloaded).toHaveBeenCalledTimes(2);
    expect(limited).toHaveBeenCalledTimes(1);
  });

  it("reports rate limits without leaking the key", async () => {
    const fetchImpl = async () =>
      new Response(JSON.stringify({ error: { message: `Quota exceeded for ${KEY}` } }), {
        status: 429,
      });
    const client = createGeminiClient({ apiKey: KEY, fetchImpl, cache: new Map() });
    const error = await client.generateJson(request).catch((e: Error) => e);
    expect((error as Error).message).toContain("429");
    expect((error as Error).message).not.toContain(KEY);
  });

  it.each([
    ["truncated output", { candidates: [{ finishReason: "MAX_TOKENS" }] }],
    ["non-JSON text", { candidates: [{ finishReason: "STOP", content: { parts: [{ text: "hi" }] } }] }],
  ])("rejects %s", async (_, body) => {
    const fetchImpl = async () => new Response(JSON.stringify(body));
    const client = createGeminiClient({ apiKey: KEY, fetchImpl, cache: new Map() });
    await expect(client.generateJson(request)).rejects.toThrow();
  });
});

function readings(fault: "cooling_pump_degradation" | "feed_surge", minutes: number) {
  const sim = createSimulator({ seed: 1 });
  const before = sim.advance(30);
  sim.inject(fault);
  return [...before, ...sim.advance(minutes * 6)];
}

/** A fake model that answers by looking at what it was asked. */
function fakeModel(handlers: {
  diagnose?: (prompt: string) => unknown;
  review?: (prompt: string) => unknown;
}): GeminiClient {
  return {
    async generateJson({ system, prompt }) {
      const isReview = system.includes("Verification Agent");
      return (isReview ? handlers.review : handlers.diagnose)?.(prompt) ?? { claims: [], verdicts: [] };
    },
  };
}

describe("model diagnosis and review in the pipeline", () => {
  const data = readings("cooling_pump_degradation", 10);

  const good: Claim = {
    id: "1",
    kind: "cause",
    causeId: "cooling_pump_degradation",
    text: "Coolant flow has fallen, which matches cooling pump degradation.",
    evidenceIds: ["reading.coolantFlowLMin", "calc.coolantFlowChange"],
    citedValues: [],
    confidence: 0.9,
  };

  it("accepts well-formed claims and prefixes their IDs by attempt", async () => {
    const client = fakeModel({ diagnose: () => ({ claims: [good] }) });
    const report = await investigate(data, { diagnose: createGeminiDiagnoser(client) });
    expect(report.rankedCauses[0].claims.map((c) => c.id)).toEqual(["a1.1"]);
    expect(report.rejectedClaims).toEqual([]);
    expect(report.degraded).toBe(false);
  });

  it("rejects the model's rule-breaking claims and retries once with the reasons", async () => {
    const prompts: string[] = [];
    const client = fakeModel({
      diagnose: (prompt) => {
        prompts.push(prompt);
        return prompts.length === 1
          ? {
              claims: [
                { ...good, id: "bad1", evidenceIds: [] },
                { ...good, id: "bad2", text: "Coolant flow is 80 L/min.", evidenceIds: ["reading.coolantFlowLMin"] },
                { ...good, id: "bad3", kind: "action", text: "Shut the feed valve.", evidenceIds: ["ref.cooling-pump"] },
                { ...good, id: "ok" },
              ],
            }
          : { claims: [{ ...good, id: "fixed", text: "Coolant flow is reduced relative to design." }] };
      },
    });
    const report = await investigate(data, { diagnose: createGeminiDiagnoser(client) });

    expect(report.rejectedClaims.flatMap((r) => r.reasons.map((x) => x.rule)).sort()).toEqual([
      "missing_evidence",
      "unsupported_action",
      "value_mismatch",
    ]);
    expect(prompts[1]).toContain("were rejected");
    expect(prompts[1]).toContain("missing_evidence");
    expect(report.rankedCauses[0].claims.map((c) => c.id)).toEqual(["a1.ok", "a2.fixed"]);
  });

  it("lets the model review reject a claim the rules accepted", async () => {
    const client = fakeModel({
      diagnose: () => ({
        claims: [
          good,
          { ...good, id: "2", text: "The pump has seized completely." },
        ],
      }),
      review: (prompt) => {
        const { claims } = JSON.parse(prompt) as { claims: { claimId: string; text: string }[] };
        return {
          verdicts: claims.map((c) => ({
            claimId: c.claimId,
            supported: !c.text.includes("seized"),
            reason: c.text.includes("seized") ? "Evidence does not show a seizure." : "ok",
          })),
        };
      },
    });
    const report = await investigate(data, {
      diagnose: createGeminiDiagnoser(client),
      review: createGeminiReviewer(client),
    });
    const rejected = report.rejectedClaims.find((r) => r.claim.text.includes("seized"))!;
    expect(rejected.reasons[0]).toMatchObject({ rule: "text_not_supported" });
    expect(report.rankedCauses[0].claims.map((c) => c.id)).toContain("a1.1");
    expect(report.trace.find((r) => r.agent === "verification")!.status).toBe("ok");
  });

  it("falls back to the rules' verdict when the review fails", async () => {
    const client = fakeModel({ diagnose: () => ({ claims: [good] }) });
    const report = await investigate(data, {
      diagnose: createGeminiDiagnoser(client),
      review: async () => {
        throw new Error("503 overloaded");
      },
    });
    const step = report.trace.find((r) => r.agent === "verification")!;
    expect(step.status).toBe("degraded");
    expect(step.note).toContain("503");
    expect(report.rankedCauses[0].claims).toHaveLength(1);
  });

  it("does not send action claims to the review", async () => {
    const reviewed: string[] = [];
    const client = fakeModel({
      review: (prompt) => {
        reviewed.push(...(JSON.parse(prompt) as { claims: { kind: string }[] }).claims.map((c) => c.kind));
        return { verdicts: [] };
      },
    });
    await investigate(data, { review: createGeminiReviewer(client) });
    expect(reviewed.length).toBeGreaterThan(0);
    expect(reviewed).not.toContain("action");
  });

  it("ignores reviewer verdicts for claims that were not requested", async () => {
    const reviewer = createGeminiReviewer(
      fakeModel({
        review: () => ({
          verdicts: [
            { claimId: "requested", supported: true, reason: "ok" },
            { claimId: "unrequested", supported: false, reason: "unsupported" },
          ],
        }),
      }),
    );
    const verdicts = await reviewer(
      [{ ...good, id: "requested" }],
      { evidence: [], hypotheses: [] },
      new AbortController().signal,
    );

    expect(verdicts.map((verdict) => verdict.claimId)).toEqual(["requested"]);
  });

  it("returns no verdicts when the reviewer response omits them", async () => {
    const reviewer = createGeminiReviewer(fakeModel({ review: () => ({}) }));
    await expect(
      reviewer([good], { evidence: [], hypotheses: [] }, new AbortController().signal),
    ).resolves.toEqual([]);
  });
});
