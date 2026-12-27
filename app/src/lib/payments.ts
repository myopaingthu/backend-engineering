import { setTimeout as sleep } from "node:timers/promises";
import CircuitBreaker from "opossum";
import { AppError } from "./errors.ts";
import { logger } from "./logger.ts";

export type Charge = { idempotencyKey: string; amountCents: number; card: string };
export type ChargeResult = { status: "paid"; ref: string } | { status: "declined" };

/** A pretend payment provider. Real ones (Stripe, Adyen) also accept an idempotency key. */
const processed = new Map<string, ChargeResult>();
export async function fakeProvider(charge: Charge): Promise<ChargeResult> {
  await sleep(20);
  if (charge.card === "tok_outage") throw new Error("provider returned 503");
  const earlier = processed.get(charge.idempotencyKey);
  if (earlier?.status === "paid") return earlier; // same key: never charge twice
  const result: ChargeResult = charge.card === "tok_declined"
    ? { status: "declined" }
    : { status: "paid", ref: `pay_${charge.idempotencyKey}` };
  processed.set(charge.idempotencyKey, result);
  return result;
}

const breaker = new CircuitBreaker(fakeProvider, {
  timeout: 3_000, // give up on a slow call
  errorThresholdPercentage: 50, // open when half of recent calls fail...
  volumeThreshold: 5, // ...once there are at least 5 to judge by
  resetTimeout: 10_000, // then let one trial call through
});
breaker.on("open", () => logger.error("payment circuit opened"));
breaker.on("close", () => logger.info("payment circuit closed"));

export async function charge(input: Charge): Promise<ChargeResult> {
  try {
    return await breaker.fire(input);
  } catch (err) {
    logger.warn({ err: (err as Error).message }, "payment provider unavailable");
    throw new AppError(503, "payment_unavailable", "Payments are temporarily unavailable, try again");
  }
}
