import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { createTracer } from "./run-step";

describe("trace callback failures", () => {
  it("does not change a successful result or invoke fallback", async () => {
    const fallback = vi.fn(() => ({ ok: false }));
    const tracer = createTracer(100, () => {
      throw new Error("callback failed");
    });
    const logError = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      await expect(
        tracer.run({
          agent: "monitoring",
          attempt: 1,
          input: {},
          schema: z.object({ ok: z.boolean() }),
          run: () => ({ ok: true }),
          fallback,
        }),
      ).resolves.toEqual({ ok: true });

      expect(fallback).not.toHaveBeenCalled();
      expect(tracer.trace).toHaveLength(1);
      expect(tracer.trace[0].status).toBe("ok");
      expect(logError).toHaveBeenCalledWith(
        "Trace callback failed:",
        expect.objectContaining({ message: "callback failed" }),
      );
    } finally {
      logError.mockRestore();
    }
  });
});
