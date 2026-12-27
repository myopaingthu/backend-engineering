let ticks = 0;
let immediateRan = false;
setImmediate(() => { immediateRan = true; });

function tick() {
  if (++ticks < 1000) process.nextTick(tick); // stays before the loop continues
  else console.log("after 1000 nextTicks, did setImmediate run?", immediateRan);
}
process.nextTick(tick);
setImmediate(() => console.log("now it did:", immediateRan));
