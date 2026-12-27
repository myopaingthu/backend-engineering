type Entity = "booking" | "event";
type Action = "created" | "deleted";
type EventName = `${Entity}.${Action}`; // all four combinations
const e: EventName = "booking.created";

// Read the parameter names out of a route path
type Params<P extends string> =
  P extends `${string}:${infer Name}/${infer Rest}` ? Name | Params<Rest>
  : P extends `${string}:${infer Name}` ? Name
  : never;
const p: Record<Params<"/events/:eventId/seats/:seatId">, string> = { eventId: "1", seatId: "A5" };
console.log(e, p);
