---
title: "System design: the method, with a URL shortener"
summary: "A repeatable plan for 45 minutes, used on the most common question of all."
minutes: 40
asked: often
---

# 7.2 System design: the method, with a URL shortener

"Design Twitter." There is no correct solution. They want to see how you turn a vague wish into a plan, and whether you know the price of your decisions. A fixed plan protects you from panic.

## The plan

| Minutes | Step | Result |
| --- | --- | --- |
| 5 | **Clarify** | 3 or 4 functions, and what is *not* included |
| 5 | **Estimate** | requests per second, storage |
| 5 | **API and data** | endpoints, tables |
| 10 | **Simple design** | boxes and arrows that work for few users |
| 15 | **Go deep** | the 2 or 3 most difficult points |
| 5 | **Finish** | failures, monitoring, what you would do next |

Talk while you draw. Say "I assume ..." and look at the interviewer: they will correct you, and that is useful.

Now with a URL shortener like bit.ly.

## 1. Clarify

*You:* "Shorten a long URL, redirect a short one, and count clicks. Custom names? Expiry? How many links per day?"

Agreed: create, redirect, simple click statistics. No user accounts. 1 million new links per day, and 100 times more reads.

**Non-functional**: redirects must be fast (under 50 ms) and almost always available. Statistics may be a minute behind.

## 2. Estimate

- Writes: 1,000,000 / 86,400 is about **12 per second**
- Reads: 100 times more, about **1,200 per second**, with a peak around 5,000
- Storage: 500 bytes per link, 365 million per year, about **180 GB per year**

Conclusion: *reads dominate, so caching matters most. One PostgreSQL server is enough for the writes.* The numbers are only useful if you conclude something from them.

## 3. API and data

```text
POST /v1/links   { "url": "https://..." }   -> 201 { "code": "aB3xY7k" }
GET  /aB3xY7k                               -> 302 Location: https://...

links(code text primary key, url text, created_at, expires_at)
```

**301 or 302?** With 301 (permanent), browsers remember the target and never ask again: fast, but clicks can no longer be counted or targets changed. So 302, with a reason. This small question separates people who repeat from people who think.

## 4. The core: creating the code

With 62 characters (a-z, A-Z, 0-9), 7 characters give 62^7, about 3.5 trillion codes.

| Way | Good | Bad |
| --- | --- | --- |
| hash of the URL, shortened | same URL, same code | collisions must be checked |
| counter, converted to base 62 | no collisions, short | guessable: everyone can read all links one after another |
| random, with a unique constraint | simple, not guessable | a rare collision: try again |

```ts file=short-code.ts
import { randomInt } from "node:crypto";
const ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

export function toBase62(n: number): string {
  let out = "";
  do { out = ALPHABET[n % 62] + out; n = Math.floor(n / 62); } while (n > 0);
  return out;
}
export const randomCode = (length = 7) => Array.from({ length }, () => ALPHABET[randomInt(62)]).join("");

console.log("counter:", toBase62(1), toBase62(125), toBase62(1_000_000), toBase62(1_000_001), "<- neighbours are easy to guess");
console.log("random: ", /^[0-9A-Za-z]{7}$/.test(randomCode()));

// How likely is a collision when a billion links already exist?
console.log("chance per new link:", `${((1e9 / 62 ** 7) * 100).toFixed(3)}%`, "-> insert, and retry on conflict");
```
```text output="node short-code.ts"
counter: 1 21 4C92 4C93 <- neighbours are easy to guess
random:  true
chance per new link: 0.028% -> insert, and retry on conflict
```

## 5. Go deep

```text
client -> CDN -> load balancer -> API (stateless, several)
                                    |-> Redis: code -> url  (cache-aside, 95% hits)
                                    |-> PostgreSQL primary + read replica
                                    `-> click events -> queue -> worker -> daily counters
```

- **Reads**: links almost never change, so they are perfect for a cache. With 95% hits, only about 60 reads per second reach the database.
- **Clicks**: do not write to the database on every redirect. Send an event, collect them, and write one sum per minute. The redirect stays fast, and works even when the statistics are down.
- **Abuse**: rate limit creation, check targets against lists of dangerous sites.
- **Later growth**: the primary key `code` would be a good shard key, because every query contains it.

## 6. Finish

- **Redis fails**: reads go to the database. 5,000 simple reads by primary key per second are possible for PostgreSQL with replicas, but I would test it.
- **What to monitor**: redirect p99, cache hit rate, queue age, error rate.
- **Not solved yet**: custom names, deletion on request, several regions.

## Common mistakes

- drawing before asking
- microservices, Kafka and Kubernetes for 12 writes per second
- buzzwords without reasons: "we use NoSQL because it scales"
- 20 minutes on a detail nobody asked about
- being silent

## Interview questions

### How do you start a system design interview?
With questions about users, functions, size, and what matters most: speed, correctness or availability. I write down the assumptions, estimate the load, and get agreement on the scope before drawing.

### SQL or NoSQL?
I start with PostgreSQL: transactions, joins, constraints, and enough performance for most systems. I choose something else for a specific access pattern: a key-value store for huge simple lookups, Elasticsearch or similar for search, a column store such as ClickHouse for analytics.

### 301 or 302 for a URL shortener?
302, if clicks should be counted or targets may change, because browsers cache a 301. With 301, there would be less load.

### How do you avoid collisions of short codes?
Random codes with a unique constraint, and a new attempt on conflict. With 3.5 trillion possibilities, that is very rare. A counter avoids collisions completely but can be guessed.

## Exercises

### Design a paste service
Like Pastebin: text up to 1 MB, optional expiry, 100,000 per day. Use the plan. 20 minutes, aloud.
<details>
<summary>Show the answer</summary>

About 1.2 writes per second. Up to 100 GB per day in the worst case, so the text belongs in object storage and only metadata in PostgreSQL. A CDN for reads. Random codes. Expiry: check `expires_at` when reading, and delete in the background (lifecycle rules of the storage). Limits: size, rate per IP. Security: serve as `text/plain` from a separate domain, so that no script can run.

</details>

## One-liners
- **Plan**: "Clarify, estimate, API and data, simple design, deep dive, failures."
- **Estimates**: "A number is only useful if a decision follows from it."
- **Simple first**: "Design for the agreed size, and say what I would change at ten times."

## Read more
- [The System Design Primer](https://github.com/donnemartin/system-design-primer)
