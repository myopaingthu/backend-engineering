type Status = "held" | "confirmed" | "expired";

function canPay(status: Status): boolean {
  return status === "held";
}
console.log(canPay("held"));

// @ts-expect-error: typo caught: "confirmd" is not a Status
canPay("confirmd");

// Get a union from a list, so that values and type cannot drift apart
const ROLES = ["customer", "organizer"] as const;
type Role = (typeof ROLES)[number]; // "customer" | "organizer"
const isRole = (x: string): x is Role => (ROLES as readonly string[]).includes(x);
console.log(isRole("organizer"), isRole("king"));
