function memoize(fn) {
  const cache = new Map();
  return (key) => {
    if (!cache.has(key)) cache.set(key, fn(key));
    return cache.get(key);
  };
}

const slowSquare = (n) => { console.log("  calculating", n); return n * n; };
const square = memoize(slowSquare);
console.log(square(9));
console.log(square(9)); // no calculation this time
