---
title: "System design: notifications and a rate limiter"
summary: "Two short designs that come up again and again, in the form of compact answers."
minutes: 30
asked: often
---

# 7.4 System design: notifications and a rate limiter

## Design 1: a notification service

"Users should get email, push and SMS." It looks harmless. The difficulties are quantity, priorities, and never annoying people.

**Clarify**: 10 million users, 20 million messages per day (about 230 per second, peaks of 5,000 during campaigns). Password codes within seconds, marketing within an hour. No duplicates. Users choose what they receive.

```text
other services --event--> notification API
                             | checks preferences, quiet hours, template, language
                             v
              +---------- queues per channel and priority ----------+
         email-high   email-low    push-high    push-low       sms
              |            |           |            |            |
           workers, each with the rate limit of its provider
              |            |           |            |            |
            SES / Postmark          FCM / APNs             SMS provider
                             |
                   status events -> table -> dashboards
```

**The decisions worth talking about**

1. **Separate queues by priority.** A campaign with 2 million emails must not delay a password code.
2. **Idempotency.** Every event has an id. A unique key on `(event_id, user_id, channel)` prevents duplicates, even if an event is delivered twice.
3. **Provider limits.** A limiter per queue, over all workers. Backoff on 429.
4. **Provider failure.** A circuit breaker, and a second provider for critical messages.
5. **Large campaigns.** Do not create 2 million jobs in one request. One job reads users page by page (cursor!) and creates jobs in batches.
6. **Preferences late.** Check them just before *sending*, because someone may unsubscribe while the message waits.
7. **Collecting.** "Ada and 12 others liked your photo", not 13 messages. Wait a few minutes and combine.

**Data**: `preferences(user_id, category, channel, enabled)`, `notifications(id, event_id, user_id, channel, status, sent_at)`, partitioned by month because it grows quickly.

**Watch**: age of the oldest message per queue, delivery rate per provider, bounces, complaints.

## Design 2: a distributed rate limiter

"Limit each API key to 100 requests per minute, over 20 servers."

**Clarify**: where, at the gateway or in each service? Is exactness required, or is 5% inaccuracy fine? What if the store fails? What about different plans?

**Algorithm**: token bucket, because API customers have natural bursts. Two numbers per key: tokens and last time.

**Store**: Redis with a Lua script, because reading, calculating and writing must be one atomic step. At 100,000 requests per second, one Redis is busy but possible. For more: Redis Cluster, with keys spread by API key.

**Latency**: about half a millisecond per request. If that is too much, each server takes a *portion* of 10 tokens from Redis and spends them locally. Ten times fewer calls, slightly less exact.

**Failure**: fail open with a local limit as a fallback, and an alert.

**Rules**: plans are in the database, cached in memory for a minute, so that a change needs no deployment.

**Response**: 429 with `Retry-After`, plus headers with the remaining quota, so that good clients can slow down by themselves.

```ts file=local-portions.ts
/** The "portion" idea: fewer trips to the shared store */
let sharedTokens = 100, trips = 0;
const takeFromStore = async (n: number) => { trips++; const got = Math.min(n, sharedTokens); sharedTokens -= got; return got; };

function createServerLimiter(portion: number) {
  let local = 0, empty = false;
  let refill: Promise<void> | null = null; // single flight again
  return async (): Promise<boolean> => {
    if (empty) return false; // remember "nothing left" until the next window
    while (local === 0) {
      refill ??= takeFromStore(portion).then((got) => { local = got; empty = got === 0; }).finally(() => { refill = null; });
      await refill;
      if (empty) return false;
    }
    local--;
    return true;
  };
}
for (const portion of [1, 10]) {
  sharedTokens = 100; trips = 0;
  const servers = [1, 2, 3, 4].map(() => createServerLimiter(portion));
  let allowed = 0;
  for (let i = 0; i < 200; i++) if (await servers[i % 4]!()) allowed++;
  console.log(`portion ${portion}: ${allowed} of 200 allowed, ${trips} trips to the store`);
}
```
```text output="node local-portions.ts"
portion 1: 100 of 200 allowed, 104 trips to the store
portion 10: 100 of 200 allowed, 14 trips to the store
```

## Interview questions

### How do you keep a marketing campaign from delaying important messages?
With separate queues and workers per priority. Priorities in one queue help too, but do not protect against a provider limit that the campaign has already used up.

### How do you prevent duplicate notifications?
A unique key from event, user and channel, stored before sending. For email, a small doubt remains if the worker dies between sending and saving. I accept it for normal messages.

### Where do you put the rate limiter?
A coarse one at the edge, against floods. A precise one in the gateway or application, where the API key and plan are known.

### Does the limiter need to be exact?
For protection, no. A few percent more is fine and allows local portions. For billing, yes. But then I count exactly in the background, and do not block on it.

## Exercises

### News feed
Users follow others and see their posts, newest first. Do you build the feed when someone *posts* or when someone *reads*?
<details>
<summary>Show the answer</summary>

**On write** (fan-out on write): each post is added to the feeds of all followers. Reading is fast, but an account with 50 million followers causes 50 million writes. **On read**: collect posts of everyone you follow. No extra writes, slow reads. The usual answer is a mix: on write for normal accounts, on read for celebrities, merged when reading.

</details>

## One-liners
- **Notifications**: "Separate queues, unique keys, preferences checked just before sending."
- **Rate limiter**: "Token bucket in Redis, atomic with Lua, fail open with a local fallback."
- **Feed**: "Fan-out on write for most, on read for celebrities."

## Read more
- [Figma: An alternative approach to rate limiting](https://www.figma.com/blog/an-alternative-approach-to-rate-limiting/)
