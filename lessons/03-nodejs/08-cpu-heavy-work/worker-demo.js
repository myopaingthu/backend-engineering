import { Worker } from "node:worker_threads";
import { once } from "node:events";

const fib = (n) => (n < 2 ? n : fib(n - 1) + fib(n - 2));

/** How often did a 5 ms heartbeat get its turn while `work` was running? */
async function heartbeats(work) {
  let beats = 0;
  const timer = setInterval(() => beats++, 5);
  await new Promise((r) => setTimeout(r, 0));
  await work();
  clearInterval(timer);
  return beats;
}

const onMain = await heartbeats(async () => fib(35));
const onWorker = await heartbeats(async () => {
  const worker = new Worker(new URL("./fib-worker.js", import.meta.url), { workerData: 35 });
  await once(worker, "message");
});
console.log("on the main thread, others got a turn:", onMain > 0);
console.log("on a worker thread, others got a turn:", onWorker > 0);
