import { monitorEventLoopDelay } from "node:perf_hooks";

const delay = monitorEventLoopDelay({ resolution: 10 });
delay.enable();
await new Promise((r) => setTimeout(r, 50));

const end = Date.now() + 200;
while (Date.now() < end) {} // somebody blocks the loop for 200 ms

await new Promise((r) => setTimeout(r, 50));
delay.disable();
console.log("worst delay was over 150ms:", delay.max / 1e6 > 150); // values are nanoseconds
