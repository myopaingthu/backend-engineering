type Ticket = { id: string; seat: string };

// "x is Ticket" tells the checker what a true answer means
function isTicket(x: unknown): x is Ticket {
  return typeof x === "object" && x !== null && "id" in x && "seat" in x;
}
const input: unknown = { id: "t1", seat: "A5" };
if (isTicket(input)) console.log(input.seat);
