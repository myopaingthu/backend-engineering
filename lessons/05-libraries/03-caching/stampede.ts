let dbCalls = 0;
const slowQuery = async () => { dbCalls++; await new Promise((r) => setTimeout(r, 20)); return "result"; };

const cache = new Map<string, string>();
async function naive(key: string) {
  const hit = cache.get(key);
  if (hit) return hit;
  const value = await slowQuery();
  cache.set(key, value);
  return value;
}
await Promise.all(Array.from({ length: 500 }, () => naive("a")));
console.log("naive:        ", dbCalls, "queries");

// Single flight: the first caller works, all others wait for the same promise
const running = new Map<string, Promise<string>>();
async function singleFlight(key: string) {
  const hit = cache.get(key);
  if (hit) return hit;
  let promise = running.get(key);
  if (!promise) {
    promise = slowQuery().then((v) => { cache.set(key, v); return v; }).finally(() => running.delete(key));
    running.set(key, promise);
  }
  return promise;
}
dbCalls = 0;
await Promise.all(Array.from({ length: 500 }, () => singleFlight("b")));
console.log("single flight:", dbCalls, "query");
