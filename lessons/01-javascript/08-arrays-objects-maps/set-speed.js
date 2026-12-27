const N = 20_000;
const list = Array.from({ length: N }, (_, i) => `user-${i}`);
const set = new Set(list);

const time = (fn) => { const s = performance.now(); fn(); return performance.now() - s; };
const slow = time(() => list.forEach((id) => list.includes(id))); // N x N steps
const fast = time(() => list.forEach((id) => set.has(id))); // N steps
console.log(`Set is more than 20x faster: ${slow / fast > 20}`);

// Turning a list into a Map is the usual cure for a loop inside a loop
const users = [{ id: 1, name: "Ada" }, { id: 2, name: "Bob" }];
const byId = new Map(users.map((u) => [u.id, u]));
console.log(byId.get(2).name);
console.log([...new Set([3, 1, 3])]);
