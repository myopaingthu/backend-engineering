import { LRUCache } from "lru-cache";
let loads = 0;
const users = new LRUCache<string, { id: string }>({
  max: 1000, // always set a limit, or it is a memory leak
  ttl: 5_000,
  allowStale: true, // serve the old value while refreshing
  fetchMethod: async (id) => { loads++; return { id }; }, // single flight is built in
});
await Promise.all([users.fetch("1"), users.fetch("1"), users.fetch("1")]);
console.log("3 readers,", loads, "load");
