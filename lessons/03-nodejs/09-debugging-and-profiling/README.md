---
title: "Debugging and profiling"
summary: "A method for finding slow code, memory problems and strange behaviour, instead of guessing."
minutes: 20
asked: sometimes
---

# 3.9 Debugging and profiling

People who debug well do not guess better. They follow a method: **observe, make one guess, test it, repeat.** Measuring comes before changing.

## Use a real debugger

`console.log` is fine for small questions. For the rest:

```bash
node --inspect-brk app.ts     # stops at the first line and waits for a debugger
```

Open `chrome://inspect` in Chrome, or press F5 in VS Code. You can stop on a line, look at every variable, walk the call stack, and stop automatically when an exception is thrown. The statement `debugger;` in your code is also a breakpoint.

> [!WARNING]
> The inspector gives full control over the process. Never open its port to the internet.

## Find slow code with a CPU profile

A profiler takes a sample of the call stack many times per second. Functions that appear in many samples use the most time.

```js file=slow.js
function findDuplicatesSlow(ids) {
  return ids.filter((id, i) => ids.indexOf(id) !== i); // a loop inside a loop
}
function findDuplicatesFast(ids) {
  const seen = new Set();
  return ids.filter((id) => seen.size === seen.add(id).size);
}
const ids = Array.from({ length: 20_000 }, (_, i) => `user-${i % 19_990}`);

const time = (fn) => { const s = performance.now(); const out = fn(ids); return [out.length, performance.now() - s]; };
const [a, slow] = time(findDuplicatesSlow);
const [b, fast] = time(findDuplicatesFast);
console.log("same answer:", a === b, a, "| more than 10x faster:", slow / fast > 10);
```
```text output="node slow.js"
same answer: true 10 | more than 10x faster: true
```

```bash
node --cpu-prof slow.js       # writes a .cpuprofile file
```

Open the file in Chrome DevTools (Performance tab) or VS Code. You get a **flame graph**: wide bars are where the time goes. Look for wide bars that contain *your* code.

## Which tool for which symptom?

| Symptom | Likely cause | Tool |
| --- | --- | --- |
| all endpoints slow, CPU at 100% | blocked event loop | `--cpu-prof`, event loop delay |
| all endpoints slow, CPU low | waiting: pool exhausted, slow database, full thread pool | traces, pool metrics, slow query log |
| one endpoint slow | one query or one call | trace, `EXPLAIN ANALYZE` |
| memory grows for hours | leak | two heap snapshots (lesson 1.14) |
| process disappears without a log | killed for using too much memory: exit code 137 | container events, `--max-old-space-size` |
| works alone, fails under load | race condition, pool too small | load test |

## Measure under load

Averages hide pain. If 99 requests take 10 ms and one takes 5 seconds, the average looks fine. Look at percentiles: **p50** is the typical user, **p95** and **p99** are the unlucky ones. Heavy users make many requests, so they meet the p99 every day.

Load test tools: **autocannon** (quick, from npm), **k6** (scripts and scenarios). Start with a small load and increase it until latency jumps. That point is your capacity.

## A production routine

1. **What changed?** Deployment, configuration, traffic, a partner. Most incidents follow a change.
2. **Stop the pain first.** Roll back or switch the feature off. Find the cause after that.
3. **Narrow it down.** All users or some? All endpoints or one? All instances or one?
4. **Prove the cause** with data, then fix it.
5. **Add a test and an alert**, so that it cannot come back quietly.

## Interview questions

### An API became slow. How do you investigate?
First the scope: one endpoint or all, since when, and what changed. Then I check CPU, event loop delay, and database time. High CPU means a profile. Low CPU means waiting, so I look at traces, pool usage and slow queries. I fix what the data shows and verify with the same metric.

### What is a flame graph?
A picture of profiler samples. The width of a bar is the share of time spent in that function and its children. The height is the call depth. I look for wide bars, not tall ones.

### Why look at p99 and not the average?
The average hides outliers. p99 shows the slowest one percent. If a page makes 50 requests, a user very likely meets it.

### What does exit code 137 mean?
The process was killed with SIGKILL (128 + 9), usually because the container used more memory than allowed. I check for leaks, and set `--max-old-space-size` to about 75% of the container's memory.

## Exercises

### Read the symptoms
At 9:00 all endpoints go from 50 ms to 10 seconds. CPU is 5%. Database CPU is 10%. The number of waiting pool clients is 200. What happened?
<details>
<summary>Show the answer</summary>

The connection pool is exhausted. Something holds connections: a transaction that waits for a slow external call, or a missing `release()`. Find sessions that are "idle in transaction" in `pg_stat_activity`, and move the external call out of the transaction.

</details>

## One-liners
- **Method**: "Measure first, change one thing, measure again."
- **Flame graph**: "Look for wide bars in my own code."
- **CPU low but slow**: "Then we are waiting for something: pool, database or thread pool."
- **Percentiles**: "Averages hide the users who are suffering."

## Read more
- [Node.js: Profiling](https://nodejs.org/en/learn/getting-started/profiling)
