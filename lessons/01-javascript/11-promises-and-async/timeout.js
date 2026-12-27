import { setTimeout as sleep } from "node:timers/promises";

try {
  // fetch(url, { signal: AbortSignal.timeout(2000) }) works the same way
  await sleep(1000, null, { signal: AbortSignal.timeout(50) });
} catch (error) {
  console.log(error.name, "/", error.cause?.name);
}
