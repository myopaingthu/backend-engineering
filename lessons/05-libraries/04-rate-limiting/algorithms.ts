type Limiter = (now: number) => boolean;

function fixedWindow(limit: number, windowMs: number): Limiter {
  let window = -1, count = 0;
  return (now) => {
    const current = Math.floor(now / windowMs);
    if (current !== window) { window = current; count = 0; }
    return ++count <= limit;
  };
}
function slidingLog(limit: number, windowMs: number): Limiter {
  let log: number[] = [];
  return (now) => {
    log = log.filter((t) => t > now - windowMs);
    if (log.length >= limit) return false;
    log.push(now);
    return true;
  };
}
function tokenBucket(capacity: number, perSecond: number): Limiter {
  let tokens = capacity, last = 0;
  return (now) => {
    tokens = Math.min(capacity, tokens + ((now - last) / 1000) * perSecond); // refill for the time passed
    last = now;
    if (tokens < 1) return false;
    tokens--;
    return true;
  };
}
// Limit: 3 per 10 seconds. Three requests just before the window ends, three just after
const times = [9000, 9500, 9800, 10_100, 10_200, 10_300];
const show = (l: Limiter) => times.map((t) => (l(t) ? "yes" : "no ")).join(" ");
console.log("fixed window ", show(fixedWindow(3, 10_000)), " <- 6 in 1.3 seconds!");
console.log("sliding log  ", show(slidingLog(3, 10_000)));
console.log("token bucket ", show(tokenBucket(3, 0.3)));
