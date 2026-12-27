const start = Date.now();
setTimeout(() => console.log("timer wanted at 0ms, came after 200ms:", Date.now() - start >= 200), 0);

function again() {
  if (Date.now() - start < 200) queueMicrotask(again); // stays in the microtask queue
}
again();
