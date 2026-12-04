/**
 * Minimal Gemini client. Server-side only: the key comes from the environment,
 * travels in a header, and never appears in errors or logs.
 */
import { createHash } from "node:crypto";

export const DEFAULT_MODEL = "gemini-3.5-flash-lite";
const ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models";
const CACHE_TTL_MS = 10 * 60 * 1000;
/** A 503 means Google is briefly overloaded, so it is worth one more try. */
const RETRY_DELAY_MS = 1000;

export interface JsonRequest {
  system: string;
  prompt: string;
  /** JSON schema the response must follow. */
  schema: object;
  signal?: AbortSignal;
}

export interface GeminiClient {
  generateJson(request: JsonRequest): Promise<unknown>;
}

export interface GeminiOptions {
  apiKey: string;
  model?: string;
  fetchImpl?: typeof fetch;
  /** Responses by request hash. Shared by default, to spare the free-tier quota. */
  cache?: Map<string, { at: number; value: unknown }>;
  retryDelayMs?: number;
  /**
   * How much the model thinks before answering. These tasks follow rules, so
   * "minimal" is several times faster with the same output. Use null to omit it.
   */
  thinkingLevel?: string | null;
}

const sharedCache = new Map<string, { at: number; value: unknown }>();

export function createGeminiClient({
  apiKey,
  model = DEFAULT_MODEL,
  fetchImpl = fetch,
  cache = sharedCache,
  retryDelayMs = RETRY_DELAY_MS,
  thinkingLevel = "minimal",
}: GeminiOptions): GeminiClient {
  const scrub = (text: string) => text.split(apiKey).join("[key]");

  return {
    async generateJson({ system, prompt, schema, signal }) {
      const hash = createHash("sha256")
        .update(JSON.stringify([model, thinkingLevel, system, prompt, schema]))
        .digest("hex");
      const hit = cache.get(hash);
      if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.value;

      const send = () =>
        fetchImpl(`${ENDPOINT}/${model}:generateContent`, {
          method: "POST",
          headers: { "content-type": "application/json", "x-goog-api-key": apiKey },
          signal,
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: system }] },
            contents: [{ role: "user", parts: [{ text: prompt }] }],
            generationConfig: {
              temperature: 0,
              responseMimeType: "application/json",
              responseJsonSchema: schema,
              ...(thinkingLevel ? { thinkingConfig: { thinkingLevel } } : {}),
            },
          }),
        });

      const waitForRetry = () =>
        new Promise<void>((resolve, reject) => {
          const timer = setTimeout(() => {
            signal?.removeEventListener("abort", onAbort);
            resolve();
          }, retryDelayMs);
          const onAbort = () => {
            clearTimeout(timer);
            signal?.removeEventListener("abort", onAbort);
            reject(signal?.reason ?? new DOMException("Aborted", "AbortError"));
          };

          if (signal?.aborted) {
            onAbort();
            return;
          }
          signal?.addEventListener("abort", onAbort, { once: true });
        });

      let response = await send();
      if (response.status === 503) {
        await response.body?.cancel();
        await waitForRetry();
        response = await send();
      }

      const body = (await response.json().catch(() => null)) as {
        error?: { message?: string };
        candidates?: { finishReason?: string; content?: { parts?: { text?: string }[] } }[];
      } | null;

      if (!response.ok) {
        const detail = scrub(body?.error?.message ?? "no details");
        throw new Error(`Gemini returned HTTP ${response.status}: ${detail}`);
      }
      const candidate = body?.candidates?.[0];
      if (candidate?.finishReason && candidate.finishReason !== "STOP") {
        throw new Error(`Gemini stopped early: ${candidate.finishReason}`);
      }
      const text = candidate?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
      let value: unknown;
      try {
        value = JSON.parse(text);
      } catch {
        throw new Error("Gemini returned text that is not valid JSON");
      }
      cache.set(hash, { at: Date.now(), value });
      return value;
    },
  };
}

/** A client from the environment, or undefined when no key is configured. */
export function geminiFromEnv(): GeminiClient | undefined {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return undefined;
  const level = process.env.GEMINI_THINKING_LEVEL?.trim();
  return createGeminiClient({
    apiKey,
    model: process.env.GEMINI_MODEL?.trim() || undefined,
    // GEMINI_THINKING_LEVEL=off omits the setting, for models that do not support it.
    thinkingLevel: level === "off" ? null : level || undefined,
  });
}
