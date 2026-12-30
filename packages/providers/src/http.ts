import { ProviderFailure } from "./provider";

export interface RetryOptions {
  attempts?: number;
  timeoutMs?: number;
  /** Longest pause worth waiting for inside one call. Longer ones are left to the caller. */
  maxDelayMs?: number;
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
}

/**
 * GET with a timeout, and exponential backoff with jitter on 429, 5xx and network
 * errors. Resolves only with a 2xx response. Messages never include headers or URLs,
 * which may hold credentials.
 */
export async function getWithRetry(
  url: string,
  headers: Record<string, string>,
  options: RetryOptions = {},
): Promise<Response> {
  const {
    attempts = 3,
    timeoutMs = 5000,
    maxDelayMs = 2000,
    fetch: doFetch = fetch,
    sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    now = Date.now,
  } = options;

  // Once any attempt has ended without an answer, we cannot know that nothing was billed.
  let unbilled = true;
  for (let attempt = 1; ; attempt++) {
    let failure: ProviderFailure;
    try {
      const response = await doFetch(url, { headers, signal: AbortSignal.timeout(timeoutMs) });
      if (response.ok) return response;
      await response.body?.cancel();
      const retryAfterSeconds = retryAfter(response, now());
      failure = new ProviderFailure(`HTTP ${response.status}`, {
        retryable: response.status === 429 || response.status >= 500,
        unbilled,
        ...(retryAfterSeconds === undefined ? {} : { retryAfterSeconds }),
      });
    } catch {
      unbilled = false;
      failure = new ProviderFailure("No response", { retryable: true, unbilled });
    }

    const requested = failure.options.retryAfterSeconds;
    const delay =
      requested === undefined ? 250 * 2 ** (attempt - 1) * (1 + Math.random()) : requested * 1000;
    if (!failure.options.retryable || attempt >= attempts || delay > maxDelayMs) throw failure;
    await sleep(delay);
  }
}

function retryAfter(response: Response, now: number): number | undefined {
  const after = Number(response.headers.get("retry-after") ?? Number.NaN);
  if (after >= 0) return after;
  const reset = Number(response.headers.get("x-rate-limit-reset") ?? Number.NaN);
  if (response.status === 429 && reset > 0) return Math.max(0, Math.ceil(reset - now / 1000));
  return undefined;
}
