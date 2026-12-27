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
