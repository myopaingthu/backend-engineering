import { setTimeout as sleep } from "node:timers/promises";

class HttpError extends Error {
  readonly status: number;
  constructor(status: number) { super(`HTTP ${status}`); this.status = status; }
}
const isTemporary = (e: unknown) => e instanceof HttpError ? [429, 502, 503, 504].includes(e.status) : true;

async function retry<T>(fn: (signal: AbortSignal) => Promise<T>, { attempts = 3, baseMs = 20, timeoutMs = 100 } = {}): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fn(AbortSignal.timeout(timeoutMs)); // each attempt has its own limit
    } catch (error) {
      if (attempt >= attempts || !isTemporary(error)) throw error;
      const ceiling = baseMs * 2 ** (attempt - 1);
      await sleep(Math.random() * ceiling); // "full jitter": anywhere between 0 and the ceiling
    }
  }
}

let calls = 0;
console.log(await retry(async () => { if (++calls < 3) throw new HttpError(503); return `ok after ${calls} calls`; }));
calls = 0;
await retry(async () => { calls++; throw new HttpError(404); }).catch((e) => console.log(e.message, "after", calls, "call"));
calls = 0;
await retry((signal) => { calls++; return sleep(5_000, "too late", { signal }); }).catch((e) => console.log(e.name, "after", calls, "calls"));
