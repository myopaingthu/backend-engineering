async function loadEvent(id: string) {
  return { id, name: "Jazz", available: 42 };
}
// No need to write this type again: ask the function
type EventView = Awaited<ReturnType<typeof loadEvent>>;
const e: EventView = await loadEvent("7");
console.log(e.available);

// Record with a union forces you to handle every member
type Status = "held" | "confirmed" | "expired";
const labels: Record<Status, string> = { held: "Waiting for payment", confirmed: "Paid", expired: "Too late" };
console.log(labels["held"]);
