function first<T>(items: T[]): T | undefined {
  return items[0];
}
const n = first([10, 20]); // T is number, so n is number | undefined
const s = first(["a", "b"]); // T is string
console.log(n?.toFixed(1), s?.toUpperCase());
