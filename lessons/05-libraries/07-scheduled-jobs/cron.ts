import { Cron } from "croner";

const next = (pattern: string, timezone: string) =>
  new Cron(pattern, { timezone, paused: true }).nextRun(new Date("2027-01-01T00:00:00Z"))?.toISOString();

// Always say which time zone. 9 o'clock where?
console.log("Bangkok:", next("0 9 * * 1", "Asia/Bangkok"));
console.log("UTC:    ", next("0 9 * * 1", "UTC"));
