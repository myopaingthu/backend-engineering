---
title: "Testing backends"
summary: "What to test at which level, real databases instead of mocks, and tests for race conditions."
minutes: 25
asked: often
---

# 4.10 Testing backends

Tests let you change code without fear. The question is not "how many?" but "which ones would catch a real bug?".

| Level | Tests | Speed | Share |
| --- | --- | --- | --- |
| **Unit** | one function, no I/O | milliseconds | rules and calculations |
| **Integration** | your code with a real database, through HTTP | tens of milliseconds | **most backend tests** |
| **End-to-end** | the complete system | seconds | a few critical paths |

Older advice says "mostly unit tests". For an API whose work is SQL and HTTP, integration tests find far more: wrong queries, missing constraints, wrong status codes. A mocked database agrees with everything you say.

## A test has three parts

Arrange, act, assert. The name describes the behaviour, not the function. Node has a test runner built in:

```ts file=pricing.test.ts
import assert from "node:assert/strict";
import { describe, it, mock } from "node:test";

export function totalCents(priceCents: number, quantity: number): number {
  const discount = quantity >= 5 ? 0.9 : 1;
  return Math.round(priceCents * quantity * discount);
}
/** Dependencies come in as arguments, so a test can pass a fake. */
async function confirm(email: string, send: (to: string) => Promise<void>): Promise<string> {
  try { await send(email); return "sent"; } catch { return "will retry"; }
}

describe("totalCents", () => {
  for (const [price, quantity, expected] of [[1000, 1, 1000], [1000, 4, 4000], [1000, 5, 4500], [333, 5, 1499]] as const) {
    it(`charges ${expected} for ${quantity} x ${price}`, () => assert.equal(totalCents(price, quantity), expected));
  }
});
describe("confirm", () => {
  it("survives a broken mail server", async () => {
    const send = mock.fn(async () => { throw new Error("smtp down"); });
    assert.equal(await confirm("ada@x.dev", send), "will retry");
    assert.equal(send.mock.callCount(), 1);
  });
});
```
```text output="node --test --test-reporter=tap pricing.test.ts | grep -E '^ +(ok|not ok)|^# (pass|fail)'"
    ok 1 - charges 1000 for 1 x 1000
    ok 2 - charges 4000 for 4 x 1000
    ok 3 - charges 4500 for 5 x 1000
    ok 4 - charges 1499 for 5 x 333
    ok 1 - survives a broken mail server
# pass 5
# fail 0
```

TicketRush uses **Vitest**, which has the same ideas plus a comfortable watch mode and rich matchers. **Jest** is common in older projects and nearly identical to write.

## Integration tests with a real database

The important choices, as TicketRush makes them:

1. **Same database as production.** SQLite in place of PostgreSQL hides differences. Use Docker, or the **Testcontainers** library, which starts containers from the test.
2. **Every test starts clean.** Empty the tables before each test, or wrap each test in a transaction that is rolled back.
3. **Go through HTTP** with supertest. Then routing, validation, authentication and SQL are all tested.
4. **Create only the data you need** with small helpers such as `createUser()` and `createEvent(10)`.

```ts
it("never oversells: 60 buyers race for 10 tickets, exactly 10 win", async () => {
  const eventId = await createEvent(10);
  const buyers = await Promise.all(Array.from({ length: 60 }, () => createUser()));
  const responses = await Promise.all(buyers.map((b, i) => book(b.auth, eventId, `race-key-${i}`)));
  expect(responses.filter((r) => r.status === 201)).toHaveLength(10);
  expect(await available(eventId)).toBe(0);
});
```

This single test protects the most important promise of the product. Break the SQL on purpose and see it fail. A test you have never seen failing proves nothing.

## What to mock

Mock what you do not control: payment providers, email, the clock. Do not mock your own database or your own modules. Too many mocks mean the test repeats the implementation and breaks with every refactoring.

## Flaky tests

A test that fails sometimes is worse than none, because people stop trusting the results. The usual causes: `sleep(100)` in place of waiting for a condition, tests that share data, dependence on the clock or on the order. Wait for conditions with `vi.waitFor`.

## Interview questions

### Unit versus integration versus end-to-end?
Unit tests check a function alone: fast and precise. Integration tests check several parts with real infrastructure. End-to-end tests check the complete system as a user would, slow and fragile. For backends, I put most effort into integration tests through HTTP against a real database.

### Would you mock the database?
Usually not. Constraints, transactions and SQL are where the bugs are. A real PostgreSQL in Docker is fast enough. I mock external services.

### How do you test for race conditions?
Start many operations at once with `Promise.all`, and check the final state in the database: exactly N succeeded, stock is zero, no duplicates.

### What is a good coverage number?
Coverage shows what is *not* tested. It does not show that the tests are good. I look for uncovered critical paths and do not chase 100 percent.

### How do you test code that depends on time?
Pass the time in as an argument or use fake timers. For database expiry, I set `expires_at` in the past.

## Exercises

### What would you test first?
You inherit a payment service without tests and must change it. Where do you begin?
<details>
<summary>Show the answer</summary>

With a few integration tests that pin down today's behaviour of the critical paths: successful payment, declined card, duplicate request, provider timeout. Then change the code. These are called characterization tests.

</details>

## One-liners
- **Level**: "For APIs, integration tests through HTTP with a real database give the most confidence."
- **Mocks**: "Mock what you do not own."
- **Races**: "Promise.all the attack, then check the final state."
- **Flaky**: "Wait for a condition, never for a time."

## Read more
- [Vitest](https://vitest.dev/guide/)
- [Testcontainers for Node.js](https://node.testcontainers.org/)
