import { AsyncLocalStorage } from "node:async_hooks";
import { setTimeout as sleep } from "node:timers/promises";

const context = new AsyncLocalStorage();
const log = (text) => console.log(`[${context.getStore()?.requestId ?? "-"}] ${text}`);

async function saveBooking() { // knows nothing about requests
  await sleep(10);
  log("saved");
}
async function handle(requestId) {
  await context.run({ requestId }, async () => {
    log("start");
    await saveBooking();
  });
}
await Promise.all([handle("req-1"), handle("req-2")]); // they overlap, but do not mix
log("outside");
