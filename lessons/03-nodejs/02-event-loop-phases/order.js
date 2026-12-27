import { readFile } from "node:fs";

readFile(import.meta.filename, () => {
  // We are now inside the poll phase
  setTimeout(() => console.log("4 timeout: timers phase of the NEXT round"), 0);
  setImmediate(() => console.log("3 immediate: check phase comes right after poll"));
  Promise.resolve().then(() => console.log("2 promise"));
  process.nextTick(() => console.log("1 nextTick"));
});
