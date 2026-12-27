import { z } from "zod";

const Envelope = z.object({
  eventId: z.string(), eventType: z.literal("order.created"), version: z.number().int(),
  correlationId: z.string(), payload: z.unknown(),
});
const V1 = z.object({ orderId: z.string(), total: z.number() }); // euros or dollars? nobody knew
const V2 = z.object({ orderId: z.string(), totalCents: z.number().int(), currency: z.string().length(3) });
type OrderCreated = z.infer<typeof V2>;

/** The only place that knows about old versions */
function parseOrderCreated(raw: string): OrderCreated {
  const event = Envelope.parse(JSON.parse(raw));
  if (event.version === 1) {
    const old = V1.parse(event.payload);
    return { orderId: old.orderId, totalCents: Math.round(old.total * 100), currency: "USD" };
  }
  if (event.version === 2) return V2.parse(event.payload); // unknown extra fields are dropped
  throw new Error(`version ${event.version} is not supported yet`);
}

const event = (version: number, payload: object) =>
  JSON.stringify({ eventId: "e1", eventType: "order.created", version, correlationId: "c1", payload });
console.log(parseOrderCreated(event(1, { orderId: "42", total: 19.99 })));
console.log(parseOrderCreated(event(2, { orderId: "43", totalCents: 500, currency: "THB", newField: "ignored" })));
for (const bad of [event(3, {}), event(2, { orderId: "44" })]) {
  try { parseOrderCreated(bad); } catch (e) { console.log("rejected:", e instanceof z.ZodError ? `${e.issues[0]!.path.join(".")} is missing` : (e as Error).message); }
}
