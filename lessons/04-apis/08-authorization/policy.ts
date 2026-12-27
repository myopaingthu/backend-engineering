type User = { id: string; role: "customer" | "organizer" | "support" };
type EventItem = { organizerId: string; startsAt: Date };

// RBAC: what a role may do in general
const permissions = {
  customer: ["event:read"],
  organizer: ["event:read", "event:create", "event:edit"],
  support: ["event:read", "booking:refund"],
} as const satisfies Record<User["role"], readonly string[]>;
type Permission = (typeof permissions)[User["role"]][number];

const can = (user: User, permission: Permission) =>
  (permissions[user.role] as readonly string[]).includes(permission);

// ABAC: rules about this object, right now
function canEditEvent(user: User, event: EventItem, now = new Date()): { ok: boolean; why?: string } {
  if (!can(user, "event:edit")) return { ok: false, why: "role" };
  if (event.organizerId !== user.id) return { ok: false, why: "not the owner" };
  if (event.startsAt <= now) return { ok: false, why: "already started" };
  return { ok: true };
}

const event = { organizerId: "o1", startsAt: new Date("2030-01-01") };
const now = new Date("2029-01-01");
console.log(canEditEvent({ id: "c1", role: "customer" }, event, now));
console.log(canEditEvent({ id: "o2", role: "organizer" }, event, now));
console.log(canEditEvent({ id: "o1", role: "organizer" }, event, now));
console.log(canEditEvent({ id: "o1", role: "organizer" }, event, new Date("2031-01-01")));
