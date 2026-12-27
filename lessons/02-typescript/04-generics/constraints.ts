// "T is any type that has an id"
function indexById<T extends { id: string }>(items: T[]): Map<string, T> {
  return new Map(items.map((item) => [item.id, item]));
}
const users = indexById([{ id: "u1", name: "Ada" }]);
console.log(users.get("u1")?.name); // still knows about name

// keyof T = the names of T's properties. K must be one of them
function pluck<T, K extends keyof T>(items: T[], key: K): T[K][] {
  return items.map((item) => item[key]);
}
const events = [{ name: "Jazz", cents: 5000 }, { name: "Rock", cents: 7000 }];
console.log(pluck(events, "cents")); // number[]
// @ts-expect-error: "price" is not a property of the events
pluck(events, "price");
