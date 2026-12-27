import client from "@prometheus-io/client";

client.collectDefaultMetrics(); // CPU, memory, event loop lag, GC

export const httpDuration = new client.Histogram({
  name: "http_request_duration_seconds",
  help: "Time to serve a request",
  // `route` is the pattern (/v1/events/:id), never the real URL: one label value per id
  // would create a new time series per event and drown Prometheus.
  labelNames: ["method", "route", "status"],
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5],
});

export const bookingsTotal = new client.Counter({
  name: "bookings_total",
  help: "Booking attempts by outcome",
  labelNames: ["outcome"],
});

export const cacheRequests = new client.Counter({
  name: "cache_requests_total",
  help: "Cache lookups by result",
  labelNames: ["result"],
});

export const registry = client.register;
