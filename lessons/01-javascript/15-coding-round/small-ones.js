const flatten = (list, depth = Infinity) =>
  list.reduce((out, x) => out.concat(Array.isArray(x) && depth > 0 ? flatten(x, depth - 1) : [x]), []);
console.log(flatten([1, [2, [3, [4]]]]), flatten([1, [2, [3]]], 1));

const curry = (fn) => function next(...args) {
  return args.length >= fn.length ? fn(...args) : (...more) => next(...args, ...more);
};
const add = curry((a, b, c) => a + b + c);
console.log(add(1)(2)(3), add(1, 2)(3));

const pipe = (...fns) => (x) => fns.reduce((value, fn) => fn(value), x);
console.log(pipe((n) => n + 1, (n) => n * 10)(4));

// Read a nested path safely
const get = (obj, path, fallback) => path.split(".").reduce((o, k) => o?.[k], obj) ?? fallback;
console.log(get({ a: { b: [{ c: 7 }] } }, "a.b.0.c"), get({}, "a.b", "none"));
