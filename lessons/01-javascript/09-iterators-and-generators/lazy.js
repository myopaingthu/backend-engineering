function* ids() { let n = 1; while (true) yield n++; }

// Iterator helpers work step by step, without building arrays in between
const firstEvenSquares = ids().filter((n) => n % 2 === 0).map((n) => n * n).take(4);
console.log([...firstEvenSquares]);
