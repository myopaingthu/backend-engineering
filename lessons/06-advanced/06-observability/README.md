---
title: "Observability: metrics and traces"
summary: "Know that something is wrong before your users tell you, and find where in minutes."
minutes: 30
asked: often
---

# 6.6 Observability: metrics and traces

You drive a car with a dashboard: speed, fuel, temperature. A backend without metrics is a car with black windows. **Observability** has three pillars:

| | Question | Tool |
| --- | --- | --- |
| **Metrics** | *Is* something wrong? Since when? | Prometheus + Grafana, Datadog |
| **Traces** | *Where* in the chain? | OpenTelemetry + Tempo, Jaeger, Honeycomb |
| **Logs** | *Why* exactly? | Pino + Loki, Elasticsearch |

## Metrics with Prometheus

Prometheus visits your app regularly (often every 15 to 60 seconds) at `/metrics` and stores the numbers. There are three types:

- **Counter**: only goes up. Requests, errors, bookings.
- **Gauge**: goes up and down. Memory, open connections, queue length.
- **Histogram**: counts values in ranges. Durations. From it you get percentiles.

```ts file=metrics.ts
import client from "@prometheus-io/client";

const registry = new client.Registry();
const duration = new client.Histogram({
  name: "http_request_duration_seconds", help: "Request duration",
  labelNames: ["route", "status"], buckets: [0.05, 0.1, 0.5, 1], registers: [registry],
});
// 95 fast requests, 5 slow ones
for (let i = 0; i < 95; i++) duration.observe({ route: "/v1/events/:id", status: 200 }, 0.03);
for (let i = 0; i < 5; i++) duration.observe({ route: "/v1/events/:id", status: 200 }, 0.8);

const text = await registry.metrics();
console.log(text.split("\n").filter((l) => /bucket|count|sum/.test(l)).join("\n"));
```
```text output="node metrics.ts"
http_request_duration_seconds_bucket{le="0.05",route="/v1/events/:id",status="200"} 95
http_request_duration_seconds_bucket{le="0.1",route="/v1/events/:id",status="200"} 95
http_request_duration_seconds_bucket{le="0.5",route="/v1/events/:id",status="200"} 95
http_request_duration_seconds_bucket{le="1",route="/v1/events/:id",status="200"} 100
http_request_duration_seconds_bucket{le="+Inf",route="/v1/events/:id",status="200"} 100
http_request_duration_seconds_sum{route="/v1/events/:id",status="200"} 6.849999999999995
http_request_duration_seconds_count{route="/v1/events/:id",status="200"} 100
```

Each bucket counts everything *up to* its limit. In Grafana, you ask with PromQL:

```text
rate(http_requests_total[5m])                                             requests per second
histogram_quantile(0.95, sum by (le) (rate(http_request_duration_seconds_bucket[5m])))      p95
```

> [!WARNING]
> **Labels multiply.** Every new combination of label values is a new time series. A label `userId` with a million users kills Prometheus. Use the route *pattern* `/v1/events/:id`, never the real URL.

## What to measure

- **RED** for each service: **R**ate (requests/s), **E**rrors, **D**uration.
- **USE** for each resource: **U**tilization, **S**aturation (waiting), **E**rrors. For example the connection pool.
- **Node**: event loop delay, heap, garbage collection.
- **Business**: bookings per minute. If they drop to zero while all technical values are green, you have found the most important alert of all.

## Traces

A **trace** is the story of one request through all services. Each step is a **span** with a start and a duration.

```text
POST /v1/bookings/7/pay                          [==============================] 820 ms
  UPDATE bookings SET status='paying'            [=] 4 ms
  payment provider                                 [========================] 760 ms   <- here
  COMMIT                                                                    [=] 6 ms
```

**OpenTelemetry** (OTel) is the open standard. Its Node SDK instruments Express, `pg`, ioredis and `fetch` automatically, if you load it before everything else:

```ts
// instrumentation.ts   ->   node --import ./instrumentation.ts app/src/server.ts
import { getNodeAutoInstrumentations } from "@opentelemetry/auto-instrumentations-node";
import { NodeSDK } from "@opentelemetry/sdk-node";

new NodeSDK({ serviceName: "ticketrush-api", instrumentations: [getNodeAutoInstrumentations()] }).start();
```

The trace id travels to the next service in the HTTP header `traceparent`. Write it into your logs too, and you can jump from a slow trace to its log lines. Storing every trace is expensive, so keep a **sample**: for example 5% of normal ones, and all with errors.

## Alerts that people respect

Alert on **symptoms** that users feel ("5% of requests fail"), not on every cause ("CPU at 80%"). Each alert must need an action *now*. Everything else goes on a dashboard. Too many false alarms, and people ignore the real one.

**SLI, SLO, error budget**: an *indicator* is what you measure (share of successful requests). An *objective* is your target (99.9%). The *error budget* is the rest: 0.1% is about 43 minutes per month. If it is used up, work on stability before new features.

## In TicketRush
[`metrics.ts`](../../../app/src/lib/metrics.ts) has a histogram per route, bookings by outcome, and cache hits. Start the app and open `/metrics`.

## Interview questions

### Metrics, logs and traces: what is each for?
Metrics are cheap numbers over time, for alerts and trends. Traces show the path and timing of one request across services. Logs give details of single events. Typical path: an alert from a metric, a trace to find the place, logs to find the reason.

### Why use a histogram for latency and not an average?
An average hides slow requests. A histogram gives percentiles, and histograms of several instances can be added together. Percentiles calculated per instance cannot.

### What is label cardinality?
The number of different label combinations. Each is stored as a separate series. User ids or full URLs as labels cause an explosion of memory use.

### What would you put on the first dashboard?
Rate, errors and duration per route, event loop delay and memory, pool usage and waiting, queue age, and one or two business numbers.

### What is an error budget?
The failures allowed by the objective. With 99.9% per month, that is about 43 minutes. It turns "how stable must we be?" into a number that product and engineering can plan with.

## Exercises

### Alert or dashboard?
(a) CPU over 80% for 5 minutes, (b) more than 2% of requests failing for 5 minutes, (c) disk full in 4 hours at the current rate, (d) one instance restarted.
<details>
<summary>Show the answer</summary>

(a) dashboard, because it can be normal under load. (b) alert: users are affected. (c) alert, with time to act. (d) dashboard, unless it repeats.

</details>

## One-liners
- **Three pillars**: "Metrics say that, traces say where, logs say why."
- **RED**: "Rate, errors, duration for every service."
- **Cardinality**: "Labels are for a few known values, never for ids."
- **Alerts**: "Alert on what users feel."

## Read more
- [OpenTelemetry for Node.js](https://opentelemetry.io/docs/languages/js/getting-started/nodejs/)
- [Google SRE book: Monitoring distributed systems](https://sre.google/sre-book/monitoring-distributed-systems/)
