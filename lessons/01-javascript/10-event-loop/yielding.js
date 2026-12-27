const items = Array.from({ length: 300_000 }, (_, i) => i);
let ticks = 0;
const heartbeat = setInterval(() => ticks++, 1);

let sum = 0;
for (let i = 0; i < items.length; i++) {
  sum += Math.sqrt(items[i]);
  // Every 1,000 items, let the event loop serve others
  if (i % 1_000 === 0) await new Promise((resolve) => setImmediate(resolve));
}
clearInterval(heartbeat);
console.log("others got a turn while we worked:", ticks > 0);
