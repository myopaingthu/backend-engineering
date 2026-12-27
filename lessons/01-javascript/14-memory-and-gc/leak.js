const mb = () => { global.gc(); return Math.round(process.memoryUsage().heapUsed / 1024 / 1024); };
const before = mb();

const cache = new Map(); // module level: reachable forever
function handleRequest(id) {
  const body = new Array(10_000).fill(id); // about 80 KB
  cache.set(id, body); // the leak: nobody ever deletes it
}
for (let i = 0; i < 500; i++) handleRequest(i);
console.log("grew by more than 30 MB:", mb() - before > 30);

cache.clear(); // unreachable now, so the GC can take it
console.log("back to normal:", mb() - before < 5);
