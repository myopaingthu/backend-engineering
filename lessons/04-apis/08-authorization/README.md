---
title: "Authorization: roles, rules and ownership"
summary: "The most common security hole on the web is a missing ownership check. Learn to close it."
minutes: 20
asked: often
---

# 4.8 Authorization: roles, rules and ownership

You know who the user is. Now: may they do *this* to *that*? **Broken access control** is number one on the OWASP Top 10, because it is so easy to forget one check.

## The bug everyone has made

```js
app.get("/bookings/:id", requireUser, async (req, res) => {
  res.json(await findBooking(req.params.id)); // whose booking is it?
});
```

The user is logged in, but changes `/bookings/7` to `/bookings/8` and reads someone else's data. This is called **IDOR** (insecure direct object reference) or **BOLA** (broken object level authorization). The strongest fix is to put the owner into the query, so that the code *cannot* forget:

```sql
SELECT * FROM bookings WHERE id = $1 AND user_id = $2
```

If nothing is found, answer 404. A 403 would tell an attacker that booking 8 exists.

Random ids (UUIDs) make guessing hard, but they are not a permission check. Ids leak through links, logs and screenshots.

## RBAC: roles

**Role-based access control**: users have roles, roles have permissions. Check the *permission*, not the role. Then adding a new role changes one table instead of fifty `if` statements.

## ABAC: rules about attributes

Roles cannot say "organizers may edit *their own* events *until they start*". **Attribute-based access control** decides with facts about the user, the object and the situation. In real systems you combine both:

```ts file=policy.ts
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
```
```text output="node policy.ts"
{ ok: false, why: 'role' }
{ ok: false, why: 'not the owner' }
{ ok: true }
{ ok: false, why: 'already started' }
```

Because the policy is a pure function, you can test every combination without a server.

## Where to check

- **Route**: role or permission. Fast, before any work.
- **Service or query**: ownership and rules, because only here do you have the object.
- **Never only in the frontend.** Hiding a button is design, not security.

**Deny by default.** A new route without a declared permission should be closed, not open.

## Multi-tenant systems

When many companies share one database, a missing `WHERE tenant_id = ...` shows one company's data to another. Do not rely on memory:

- take the tenant from the *token*, never from the request body
- give every repository function a required `tenantId`
- add PostgreSQL **row-level security**, so that the database itself filters the rows

## Tools

For larger rule sets: **CASL** (rules in JavaScript), **OPA** or **Cedar** (separate policy languages), **OpenFGA** or **SpiceDB** (relations such as "editor of the folder that contains this file", as in Google Drive).

## In TicketRush
[`requireRole`](../../../app/src/middleware/auth.ts) guards the route. Ownership sits in the SQL of the [bookings service](../../../app/src/modules/bookings/service.ts). A test checks that a stranger gets 404.

## Interview questions

### RBAC versus ABAC?
RBAC gives permissions by role: simple and easy to audit. ABAC decides with attributes of user, object and context, for rules such as ownership or time. I use roles for the coarse check and attribute rules for the object.

### What is IDOR and how do you prevent it?
Changing an id in a request gives access to someone else's object. I include the owner or tenant in each query, answer 404 if it does not match, and write a test with a second user for each endpoint.

### Should roles be stored in the JWT?
It saves a lookup, but a changed role takes effect only when the token expires. With 15 minutes that is often fine. For sensitive actions, I check the current role in the database.

### Where do you put authorization code?
The coarse check in middleware or a guard, object rules in the service as pure policy functions. Everything is denied unless a rule allows it.

## Exercises

### Find the hole
```ts
app.patch("/users/:id", requireUser, async (req, res) => {
  await db.users.update(req.params.id, req.body);
});
```
<details>
<summary>Show the answer</summary>

Two holes. Nobody checks that `:id` is the current user. And the raw body allows `{"role": "organizer"}` (mass assignment). Compare the ids, and parse the body with a schema that lists the allowed fields.

</details>

## One-liners
- **AuthN vs AuthZ**: "Who are you, versus what may you do."
- **IDOR**: "Logged in is not enough: is this object yours?"
- **Default**: "Deny by default, put ownership in the query."
- **Check permissions**: "I check permissions, not role names."

## Read more
- [OWASP API Security: Broken object level authorization](https://owasp.org/API-Security/editions/2023/en/0xa1-broken-object-level-authorization/)
