import superjson from "superjson";
import type { SuperJSONResult } from "superjson";
import { PROMISE_PLATFORM_API_URL } from "./config.js";

export type PlatformClientOptions = {
  accessToken: string;
  requestId?: string;
};

export class PromisePlatformError extends Error {
  constructor(readonly status: number, readonly code?: string) {
    super(`Promise platform call failed: ${status}`);
  }
}

export class PromisePlatformClient {
  private readonly accessToken: string;
  private readonly requestId: string | undefined;

  constructor(options: PlatformClientOptions) {
    this.accessToken = options.accessToken;
    this.requestId = options.requestId;
  }

  async call<Output>(
    procedure: string,
    input: Record<string, unknown>,
    kind: "query" | "mutation" = "query",
  ): Promise<Output> {
    const url = new URL(`/api/trpc/${encodeURIComponent(procedure)}`, PROMISE_PLATFORM_API_URL);
    const serializedInput = JSON.stringify(superjson.serialize(input));
    if (kind === "query") url.searchParams.set("input", serializedInput);
    const response = await fetch(url, {
      method: kind === "query" ? "GET" : "POST",
      headers: {
        "authorization": `Bearer ${this.accessToken}`,
        "content-type": "application/json",
        ...(this.requestId ? { "x-request-id": this.requestId } : {}),
      },
      ...(kind === "mutation" ? { body: serializedInput } : {}),
      signal: AbortSignal.timeout(15_000),
    });

    if (!response.ok) {
      throw new PromisePlatformError(response.status);
    }

    const envelope = await response.json() as {
      result?: { data?: unknown };
      error?: { json?: { data?: { code?: string } } };
    };
    if (envelope.error) {
      throw new PromisePlatformError(502, envelope.error.json?.data?.code);
    }
    if (!envelope.result || !("data" in envelope.result)) {
      throw new Error("Promise platform call returned an invalid response");
    }
    return superjson.deserialize(envelope.result.data as SuperJSONResult) as Output;
  }
}
