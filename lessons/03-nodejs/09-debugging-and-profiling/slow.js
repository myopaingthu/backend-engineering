function findDuplicatesSlow(ids) {
  return ids.filter((id, i) => ids.indexOf(id) !== i); // a loop inside a loop
}
function findDuplicatesFast(ids) {
  const seen = new Set();
  return ids.filter((id) => seen.size === seen.add(id).size);
}
const ids = Array.from({ length: 20_000 }, (_, i) => `user-${i % 19_990}`);

const time = (fn) => { const s = performance.now(); const out = fn(ids); return [out.length, performance.now() - s]; };
const [a, slow] = time(findDuplicatesSlow);
const [b, fast] = time(findDuplicatesFast);
console.log("same answer:", a === b, a, "| more than 10x faster:", slow / fast > 10);
