const point: [x: number, y: number] = [3, 4]; // a tuple: fixed length, named positions
const prices: Record<string, number> = { vip: 200, normal: 50 };

// With noUncheckedIndexedAccess, a lookup may be undefined. That is honest
const price = prices["child"];
console.log(point[0], price?.toFixed(2) ?? "no such ticket type");
