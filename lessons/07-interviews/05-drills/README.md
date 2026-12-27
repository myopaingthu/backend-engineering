---
title: "Drills: what does it print, what is wrong?"
summary: "Twenty-four quick tasks in the style of real interviews. Answer aloud before you look."
minutes: 45
asked: often
---

# 7.5 Drills: what does it print, what is wrong?

Cover the answers. Say your answer *and the reason* aloud. If you hesitate, go back to the lesson in brackets.

## Exercises

### 1. Hoisting (1.4)
```js
console.log(a, typeof b);
var a = 1;
function b() {}
```
<details>
<summary>Show the answer</summary>

`undefined function`. `var a` exists without a value, and the function is completely ready.

</details>

### 2. Closures (1.5)
```js
const fns = [];
for (var i = 0; i < 3; i++) fns.push(() => i);
console.log(fns.map((f) => f()));
```
<details>
<summary>Show the answer</summary>

`[3, 3, 3]`. All share one `i`. With `let`: `[0, 1, 2]`.

</details>

### 3. this (1.6)
```js
const user = { name: "Ada", hi() { return this?.name; }, arrow: () => typeof this };
const { hi } = user;
console.log(user.hi(), hi());
```
In an ES module.
<details>
<summary>Show the answer</summary>

`Ada undefined`. After destructuring, `hi()` is a plain call, so `this` is `undefined`.

</details>

### 4. Coercion (1.2)
```js
console.log("5" + 1, "5" - 1, [] + [], +"", null + 1, undefined + 1);
```
<details>
<summary>Show the answer</summary>

`"51"`, `4`, `""`, `0`, `1`, `NaN`. Plus with a string joins text. Minus always converts to numbers.

</details>

### 5. Order (1.10)
```js
setTimeout(() => console.log(1), 0);
(async () => { console.log(2); await 0; console.log(3); })();
Promise.resolve().then(() => console.log(4));
console.log(5);
```
<details>
<summary>Show the answer</summary>

`2 5 3 4 1`. The async function runs immediately until `await`. Then microtasks in order, then the timer.

</details>

### 6. References (1.3)
```js
const a = { n: 1 };
const b = { ...a, inner: a };
b.n = 2; b.inner.n = 3;
console.log(a.n, b.n);
```
<details>
<summary>Show the answer</summary>

`3 2`. `b.n` is a copy, but `b.inner` is the same object as `a`.

</details>

### 7. Sorting (1.8)
```js
const x = [3, 20, 100];
const y = x.sort();
console.log(y, x === y);
```
<details>
<summary>Show the answer</summary>

`[100, 20, 3] true`. Compared as text, and `sort` changes and returns the same array.

</details>

### 8. Promises (1.11)
```js
Promise.reject(new Error("x"))
  .catch(() => "a")
  .then((v) => { console.log(v); throw new Error("y"); })
  .finally(() => console.log("f"))
  .catch((e) => console.log(e.message));
```
<details>
<summary>Show the answer</summary>

`a`, `f`, `y`. `catch` returns a normal value, so the chain continues successfully. `finally` passes the error on.

</details>

### 9. forEach (1.11)
```js
async function run(ids) {
  ids.forEach(async (id) => { await save(id); });
  console.log("all saved");
}
```
<details>
<summary>Show the answer</summary>

It prints "all saved" before anything is saved, and errors are lost. Use `for...of` with `await`, or `await Promise.all(ids.map(save))`.

</details>

### 10. Slow endpoint (1.11)
```js
const user = await getUser(id);
const orders = await getOrders(id);
const messages = await getMessages(id);
```
<details>
<summary>Show the answer</summary>

Three independent calls, one after another. `Promise.all` makes it as fast as the slowest one.

</details>

### 11. Types (2.1)
```ts
const user = (await res.json()) as User;
sendMail(user.email.toLowerCase());
```
<details>
<summary>Show the answer</summary>

`as` checks nothing. If `email` is missing, it crashes, or worse, wrong data travels on. Validate with `User.parse(...)`.

</details>

### 12. Streams (3.4)
```js
app.get("/export", async (req, res) => {
  const rows = await db.query("SELECT * FROM orders");
  res.send(toCsv(rows));
});
```
<details>
<summary>Show the answer</summary>

All orders are in memory, twice. The process may die with large tables. Use a cursor or query stream and `pipeline` to the response, or a background job.

</details>

### 13. Injection (4.4)
```js
db.query(`SELECT * FROM events ORDER BY ${req.query.sort}`);
```
<details>
<summary>Show the answer</summary>

SQL injection. Column names cannot be parameters, so use a map: `const columns = { date: "starts_at", price: "price_cents" }`, and refuse unknown keys.

</details>

### 14. Pool (4.5)
```js
const c = await pool.connect();
await c.query("BEGIN");
const paid = await fetch(paymentUrl);
await c.query("UPDATE ...");
await c.query("COMMIT");
c.release();
```
<details>
<summary>Show the answer</summary>

A network call inside a transaction holds locks and a connection. There is no timeout. On an error, there is no ROLLBACK and no `release`. And if the update fails after paying, money is gone. See `payBooking` in TicketRush.

</details>

### 15. Race (4.5)
```js
const coupon = await db.findCoupon(code);
if (!coupon.used) { await db.markUsed(code); applyDiscount(); }
```
<details>
<summary>Show the answer</summary>

Two requests can both read `used = false`. Use `UPDATE coupons SET used = true WHERE code = $1 AND used = false` and check that one row changed.

</details>

### 16. Access (4.8)
```js
app.get("/invoices/:id", requireUser, async (req, res) => res.json(await findInvoice(req.params.id)));
```
<details>
<summary>Show the answer</summary>

No ownership check (IDOR). Add `AND user_id = $2` to the query, and answer 404.

</details>

### 17. Secrets (4.7)
```js
const token = jwt.sign({ id: user.id, email: user.email, cardNumber }, "secret123");
```
<details>
<summary>Show the answer</summary>

A JWT is readable by everyone, so no card number. The secret is weak and in the code. There is no expiry, no issuer and no audience.

</details>

### 18. Cache (5.3)
```js
await redis.del(`user:${id}`);
await db.updateUser(id, data);
```
<details>
<summary>Show the answer</summary>

Wrong order. Between the two lines, a reader can store the old row again. First write, then delete, and always have a TTL.

</details>

### 19. Limiter (5.4)
```js
const n = Number(await redis.get(key));
if (n >= 100) return res.sendStatus(429);
await redis.set(key, n + 1, "EX", 60);
```
<details>
<summary>Show the answer</summary>

A race between GET and SET lets too many through. And the expiry is renewed with every request, so for an active client the window never ends. Use `INCR` with an expiry only for the first, in a script.

</details>

### 20. Queue (5.5)
```js
new Worker("payments", async (job) => {
  await chargeCard(job.data.card, job.data.cents);
  await db.markPaid(job.data.orderId);
});
```
<details>
<summary>Show the answer</summary>

If it crashes after charging, the job runs again and charges twice. Send the order id as idempotency key to the provider. And no card data in the queue: use a token.

</details>

### 21. Cron (5.7)
```js
cron.schedule("0 8 * * *", sendDailyReport); // deployed with 4 replicas
```
<details>
<summary>Show the answer</summary>

Four reports, and at 8:00 in the time zone of the container. Use a shared scheduler and an explicit time zone.

</details>

### 22. Retry (6.2)
```js
while (true) { try { return await fetch(url, { method: "POST", body }); } catch {} }
```
<details>
<summary>Show the answer</summary>

No limit, no pause, no timeout. It repeats a POST that may already have worked. Use few attempts, backoff with jitter, `AbortSignal.timeout`, and an idempotency key.

</details>

### 23. Health (6.7)
```js
app.get("/healthz", async (req, res) => { await db.query("SELECT 1"); res.send("ok"); }); // liveness
```
<details>
<summary>Show the answer</summary>

A short database problem would restart all instances. Liveness checks only the process. The database belongs into readiness.

</details>

### 24. Leak (1.14)
```js
const cache = {};
export async function getUser(id) { return (cache[id] ??= await loadUser(id)); }
```
<details>
<summary>Show the answer</summary>

It grows forever, and never shows changes. Also, two calls at the same time both load. Use an LRU cache with maximum size, TTL and a shared promise.

</details>

## Interview questions

### How should you practise with these?
Three rounds with a day in between. Mark the ones you got wrong, and repeat only those. In the interview, say the *reason* first and the output second: that is what gets points.

### What if you cannot solve a task in the interview?
Say what you see: "I expect A before B, because ... I am not sure about C." Then test it with a small example. Interviewers score the way there, and a calm method counts more than a lucky answer.

## One-liners
- **Practice**: "Reason first, answer second, aloud."

## Read more
- [javascript.info: Tasks and explanations](https://javascript.info/)
