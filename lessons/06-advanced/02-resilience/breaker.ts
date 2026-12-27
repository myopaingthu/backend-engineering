import CircuitBreaker from "opossum";
import { setTimeout as sleep } from "node:timers/promises";

let healthy = false, realCalls = 0;
const provider = async () => { realCalls++; if (!healthy) throw new Error("provider down"); return "paid"; };

const breaker = new CircuitBreaker(provider, {
  timeout: 500, errorThresholdPercentage: 50, volumeThreshold: 3, resetTimeout: 50,
});
breaker.on("open", () => console.log("  -- circuit OPEN"));
breaker.on("halfOpen", () => console.log("  -- circuit HALF-OPEN"));
breaker.on("close", () => console.log("  -- circuit CLOSED"));

for (let i = 0; i < 6; i++) await breaker.fire().catch((e: Error) => console.log(e.message));
console.log("6 requests, but only", realCalls, "reached the provider");

healthy = true;
await sleep(80);
console.log(await breaker.fire());
