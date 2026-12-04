import { describe, expect, it } from "vitest";
import { REPORT_DISCLAIMER } from "@/schemas/report";
import { encodeEvent } from "@/lib/sse";
import type { AgentResult } from "@/schemas/agent";
import type { IncidentReport } from "@/schemas/report";
import { consumeInvestigationStream } from "./use-investigation";

const report: IncidentReport = {
  id: "report",
  createdAt: "2026-12-04T00:00:00.000Z",
  degraded: false,
  window: { fromT: 0, toT: 0 },
  disclaimer: REPORT_DISCLAIMER,
  timeline: [],
  alerts: [],
  observations: [],
  evidence: [],
  rankedCauses: [],
  rejectedClaims: [],
  uncertainty: [],
  riskFlags: [],
  references: [],
  trace: [],
};

const trace: AgentResult = {
  agent: "monitoring",
  attempt: 1,
  status: "ok",
  startedAt: "2026-12-04T00:00:00.000Z",
  durationMs: 1,
  input: {},
  output: {},
};

function controlledStream() {
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>(
    { start: (streamController) => (controller = streamController) },
    { highWaterMark: 0 },
  );
  const encoder = new TextEncoder();
  return {
    body,
    send(...events: { event: string; data: unknown }[]) {
      controller.enqueue(encoder.encode(events.map(({ event, data }) => encodeEvent(event, data)).join("")));
    },
    close() {
      controller.close();
    },
  };
}

describe("investigation stream ownership", () => {
  it("ignores an older result that arrives before the current result", async () => {
    let active = "A";
    const stored: string[] = [];
    const handled: string[] = [];
    const a = controlledStream();
    const b = controlledStream();
    const process = (id: string, stream: ReturnType<typeof controlledStream>) =>
      consumeInvestigationStream(
        stream.body,
        () => active === id,
        (step) => handled.push(`${id}:trace:${step.agent}`),
        (value) => {
          handled.push(`${id}:report`);
          stored.push(value.id);
        },
        (message) => handled.push(`${id}:error:${message}`),
      );

    const pendingA = process("A", a);
    active = "B";
    const pendingB = process("B", b);
    a.send({ event: "trace", data: trace }, { event: "report", data: report });
    await pendingA;
    expect(handled).toEqual([]);
    expect(stored).toEqual([]);

    b.send({ event: "trace", data: trace }, { event: "report", data: { ...report, id: "B" } });
    await pendingB;
    expect(handled).toEqual(["B:trace:monitoring", "B:report"]);
    expect(stored).toEqual(["B"]);
  });

  it("ignores an older result that arrives after the current result", async () => {
    let active = "A";
    const stored: string[] = [];
    const handled: string[] = [];
    const a = controlledStream();
    const b = controlledStream();
    const process = (id: string, stream: ReturnType<typeof controlledStream>) =>
      consumeInvestigationStream(
        stream.body,
        () => active === id,
        (step) => handled.push(`${id}:trace:${step.agent}`),
        (value) => {
          handled.push(`${id}:report`);
          stored.push(value.id);
        },
        (message) => handled.push(`${id}:error:${message}`),
      );

    const pendingA = process("A", a);
    active = "B";
    const pendingB = process("B", b);
    b.send({ event: "report", data: { ...report, id: "B" } });
    await pendingB;
    a.send({ event: "trace", data: trace }, { event: "report", data: report });
    await pendingA;

    expect(handled).toEqual(["B:report"]);
    expect(stored).toEqual(["B"]);
  });

  it("stores a validated report, stops reading, and releases the reader", async () => {
    const stream = controlledStream();
    const stored: string[] = [];
    const pending = consumeInvestigationStream(
      stream.body,
      () => true,
      () => {},
      (value) => stored.push(value.id),
      (message) => stored.push(message),
    );

    stream.send({ event: "report", data: report });
    await pending;
    stream.send({ event: "error", data: { message: "late failure" } });

    expect(stored).toEqual(["report"]);
    expect(stream.body.locked).toBe(false);
  });

  it("keeps the early stream-close error path", async () => {
    const stream = controlledStream();
    const errors: string[] = [];
    const pending = consumeInvestigationStream(stream.body, () => true, () => {}, () => {}, (e) => errors.push(e));

    stream.close();
    await pending;

    expect(errors).toEqual(["The connection closed before the report arrived."]);
    expect(stream.body.locked).toBe(false);
  });

  it("ignores a report received after reset", async () => {
    let active = true;
    const stream = controlledStream();
    const stored: string[] = [];
    const pending = consumeInvestigationStream(
      stream.body,
      () => active,
      () => {},
      (value) => stored.push(value.id),
      (message) => stored.push(message),
    );

    active = false;
    stream.send({ event: "report", data: report });
    await pending;

    expect(stored).toEqual([]);
    expect(stream.body.locked).toBe(false);
  });
});
