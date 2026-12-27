---
title: "System design: ticket booking"
summary: "The design behind TicketRush, told the way you would tell it in an interview."
minutes: 40
asked: often
---

# 7.3 System design: ticket booking

"Design Ticketmaster" is popular because one system contains it all: extreme peaks, strict correctness, payments and real time. You have a running version of it in this repository.

## Clarify

**Functions**: list events, show availability, book up to 6 tickets, pay, receive tickets by email.
**Not included**: seat maps, resale, recommendations.
**What matters**: *never* sell a ticket twice. The event page must survive the opening of sales. A booking may take two seconds.

**Size**: 1,000 events, normally quiet. The large one: 500,000 people for 50,000 tickets at 10:00.

## The insight that shapes everything

Reads and writes have *opposite* needs.

| | Event page (reads) | Booking (writes) |
| --- | --- | --- |
| Volume | enormous | limited by the number of tickets |
| Correctness | 5 seconds old is fine | must be exact |
| Solution | CDN and cache | one transaction in PostgreSQL |

Say this sentence in the interview, and the rest follows.

## Booking in two steps

People need minutes to pay. Nobody else may get their tickets in this time, but the tickets must not be blocked forever either.

```text
        book                pay                    provider ok
(none) ------> HELD ---------------> PAYING -----------------> CONFIRMED
                |  5 minutes over       | declined: back to HELD
                v                       
             EXPIRED -> tickets return to the pool
```

**Data model**

```text
events(id, name, starts_at, price_cents, capacity, available  CHECK (available >= 0))
bookings(id, user_id, event_id, quantity, status, expires_at)
idempotency_keys(user_id, key, request_hash, response)   PK (user_id, key)
outbox(id, type, payload, published_at)
```

## One booking request, step by step

All of this is a single transaction:

1. **Claim the idempotency key.** A double click waits here and then receives the first answer.
2. **Take the tickets**: `UPDATE events SET available = available - 2 WHERE id = 42 AND available >= 2`. Zero rows changed? Sold out: 409.
3. **Create the booking** with `expires_at = now() + 5 minutes`.
4. **Write the event** into the outbox.

After COMMIT, the worker schedules the expiry job, updates the cache, and pushes the new number to open browsers.

**Payment** happens *outside* of any transaction. `held -> paying` is an atomic update that works as a lock. Then the provider is called with the booking id as idempotency key, behind a circuit breaker.

## The measured result

The script `npm run rush` simulates it against the running API: one process, PostgreSQL and Redis, all on one small machine with two CPU cores.

```text
2000 buyers, 100 tickets, 2400 requests in 2.97s
201 held          100
201 replayed       20      <- double clicks
409 sold_out     2280
latency  p50 2227ms  p95 2748ms  p99 2790ms
database available=0 booked=100  NOT OVERSOLD
```

Correct, but look at the latency. All requests arrived at once and waited in line, for a pool of 10 connections and for *one row*. Which leads to the most interesting question.

## Where it breaks, and what comes next

All bookings of one event change the same row, one after another. If a transaction holds the lock for 2 ms, the ceiling is about 500 bookings per second *for this event*, no matter how many servers you add. This is called a **hot row**. What helps, in this order:

1. **Turn people away early.** A flag "sold out" in Redis answers the 450,000 who are too late, without touching the database.
2. **A waiting room.** Let in only as many as can be served, for example 300 per second. Users see "you are number 12,408". It is fair, and it protects everything behind it. The large ticket sellers do this.
3. **Split the stock.** Ten rows with 5,000 tickets each, choose one at random, and try the others when it is empty. Ten times the throughput, more complicated at the end.
4. **Reserve in Redis first** with an atomic script, and write to PostgreSQL after. Very fast, but now you must handle two systems disagreeing.

Good answer: "I would begin with 1 and 2, because they are simple and also solve the peak for all other parts."

**With numbered seats**, there is one row per seat, and the conflict spreads by itself: `UPDATE seats SET booking_id = $1 WHERE id = ANY($2) AND booking_id IS NULL`, and check that all rows changed.

## Failures

| What fails | What happens |
| --- | --- |
| Redis | cache and limits fall back, bookings continue, jobs wait |
| the worker | outbox fills up and is processed later. Holds expire late |
| payment provider | circuit opens, booking stays held, 503 with a clear message |
| API process in the middle of a payment | the sweep resets it after 2 minutes, and the idempotency key prevents a second charge |
| PostgreSQL | nothing can be booked. Failover to a replica in about a minute |

## Bots

Limits per account and IP, at most 6 tickets, confirmed email or phone, CAPTCHA in the waiting room, and names on tickets for popular events.

## Interview questions

### How do you make sure no ticket is sold twice?
One atomic update with a condition, and a check constraint as the last defence. A test with many parallel buyers proves it. The cache is never used for the decision.

### Why not simply lock with Redis?
The truth is in PostgreSQL. A lock with an expiry time can fail when a process pauses. The database already has exact row locks that are bound to the transaction.

### What happens if the user pays at the moment the hold expires?
Both try to change the status with a condition: payment moves `held` to `paying`, expiry moves `held` to `expired`. The database lets only one win. The other changes 0 rows and reacts to it.

### How do you handle 500,000 users at 10:00?
Event page from the CDN, a waiting room that admits a fixed rate, a quick "sold out" answer from Redis, and the database sees only the admitted buyers.

### The payment succeeded, but your server crashed before saving it. What now?
The booking is in `paying`. A sweep finds it after 2 minutes. The next attempt uses the same idempotency key, and the provider returns the first result. For complete safety, a reconciliation job compares our data with the provider's every hour.

## Exercises

### Extend it: a waiting list
When a hold expires, the first person on a waiting list should get the tickets for 10 minutes. Which tables, events and jobs?
<details>
<summary>Show the answer</summary>

Table `waitlist (event_id, user_id, quantity, created_at)`. The consumer of `booking.expired` takes the first matching entry with `FOR UPDATE SKIP LOCKED`, and creates a hold for that user in the *same* transaction in which tickets are taken, so that nobody is faster. Then an outbox event sends the email. If that hold expires, the same path runs again.

</details>

### Build it
Add `DELETE /v1/bookings/:id` to TicketRush, to cancel a hold. With tests.
<details>
<summary>Show the answer</summary>

`UPDATE bookings SET status = 'expired' WHERE id = $1 AND user_id = $2 AND status = 'held' RETURNING ...`, add the quantity back in the same transaction, write `booking.expired` to the outbox, and answer 204. Tests: tickets return, twice is harmless, a stranger gets 404, a confirmed booking gets 409.

</details>

## One-liners
- **Core**: "Reads may be old, bookings must be exact, so they take different paths."
- **Hold**: "Reserve now, pay within five minutes, or the tickets go back."
- **Hot row**: "One event is one row, so I control how many people reach it."

## Read more
- [Stripe: Designing robust APIs with idempotency](https://stripe.com/blog/idempotency)
