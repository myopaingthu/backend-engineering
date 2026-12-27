---
title: "Error handling"
summary: "Expected failures versus bugs, where to catch, and how to keep the original cause."
minutes: 20
asked: sometimes
---

# 1.12 Error handling

Not all errors are equal. Before writing a `catch`, decide which kind you are looking at.

| | Operational error | Programmer error |
| --- | --- | --- |
| Example | card declined, network down, email already used | reading a property of `undefined`, wrong argument |
| Can a correct program see it? | yes, every day | no, it is a bug |
| What to do | handle it: retry, tell the user | log it, answer 500, fix the code |

## Throw real errors, and make your own

Always throw `Error` objects, never strings, because only errors carry a stack trace. For expected failures, create a class with a machine-readable `code`:

```js file=custom-error.js
class AppError extends Error {
  constructor(status, code, message, options) {
    super(message, options);
    this.name = "AppError";
    this.status = status;
    this.code = code;
  }
}

function reserve(left) {
  if (left === 0) throw new AppError(409, "sold_out", "No tickets left");
  return "reserved";
}

try {
  reserve(0);
} catch (error) {
  if (error instanceof AppError) console.log(error.status, error.code);
  else throw error; // not ours: do not hide a bug
}
```
```text output="node custom-error.js"
409 sold_out
```

That last line matters. A `catch` that swallows everything turns a clear crash into a mystery.

## Add context, keep the cause

"Connection refused" alone does not tell you what the program was doing. Wrap the error, and pass the original as `cause`.

```js file=cause.js
async function loadUser(id) {
  try {
    throw new Error("ECONNREFUSED 127.0.0.1:5432"); // pretend the database is down
  } catch (cause) {
    throw new Error(`could not load user ${id}`, { cause });
  }
}
try {
  await loadUser(42);
} catch (error) {
  console.log(error.message);
  console.log("  caused by:", error.cause.message);
}
```
```text output="node cause.js"
could not load user 42
  caused by: ECONNREFUSED 127.0.0.1:5432
```

## finally: clean up on every path

`finally` runs after success, after an error, and even after `return`. Use it to give back what you borrowed: connections, locks, files.

```js file=finally.js
const pool = { free: 1, take() { this.free--; }, release() { this.free++; } };

function query(fail) {
  pool.take();
  try {
    if (fail) throw new Error("bad SQL");
    return "rows";
  } finally {
    pool.release(); // without this, each failure loses one connection forever
  }
}
console.log(query(false), "free:", pool.free);
try { query(true); } catch (e) { console.log(e.message, "- free:", pool.free); }
```
```text output="node finally.js"
rows free: 1
bad SQL - free: 1
```

## Async errors

`try/catch` catches a promise's error only if you `await` the promise inside the `try`.

```js file=async-trap.js
const save = async () => { throw new Error("disk full"); };

async function wrong() {
  try { return save(); } catch { return "handled"; } // returns the promise, already outside
}
async function right() {
  try { return await save(); } catch { return "handled"; }
}
console.log(await wrong().catch((e) => `escaped: ${e.message}`));
console.log(await right());
```
```text output="node async-trap.js"
escaped: disk full
handled
```

## The last safety net

```js
process.on("uncaughtException", (error) => {
  logger.fatal({ error }, "uncaught exception");
  process.exit(1); // the program is in an unknown state: do not continue
});
```

Do not use this to keep running. After an unknown error, memory may hold half-finished work. Exit, and let Docker, Kubernetes or PM2 start a clean process.

## In TicketRush
[`AppError`](../../../app/src/lib/errors.ts) marks expected failures. One [error handler](../../../app/src/middleware/errorHandler.ts) turns them into responses. Unknown errors are logged in full and answered with a plain 500, so internal details never reach the client.

## Interview questions

### Operational versus programmer errors?
Operational errors are expected in a correct program: timeouts, invalid input, conflicts. I handle them. Programmer errors are bugs. I log them, fail the request, and fix the code instead of catching them.

### Where should errors be caught?
Where something useful can be done: a retry, a fallback, or a translation into a clearer error. Everything else should travel up to one central handler. Catching in every function creates noise and hides bugs.

### Should a process continue after uncaughtException?
No. Its state is unknown. Log, finish quickly, exit with a non-zero code, and let the process manager restart it.

### What is error.cause?
A standard way to link errors. I throw a new error with context and keep the original in `cause`, so logs show both the business operation and the technical reason.

## Exercises

### What is returned?
```js
function f() { try { return "try"; } finally { return "finally"; } }
```
<details>
<summary>Show the answer</summary>

`"finally"`. A `return` in `finally` replaces the earlier one, and it would even swallow an exception. Never return from `finally`.

</details>

### Improve this code
```js
try { await chargeCard(); await saveBooking(); } catch (e) { console.log("error"); }
```
<details>
<summary>Show the answer</summary>

Problems: the error is swallowed, the message has no details, and if `saveBooking` fails after the charge, the customer paid for nothing. Log with the cause, rethrow, and make the flow safe: save a pending booking first, charge with an idempotency key, then confirm. TicketRush's `payBooking` does exactly that.

</details>

## One-liners
- **Two kinds**: "I handle operational errors and I crash on programmer errors."
- **Cause**: "Wrap errors with context and keep the original in cause."
- **finally**: "finally is where borrowed resources are given back."
- **Async**: "return await inside try, or the catch never sees it."

## Read more
- [MDN: Error cause](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Error/cause)
