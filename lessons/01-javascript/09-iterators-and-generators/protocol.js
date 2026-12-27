const countdown = {
  from: 3,
  [Symbol.iterator]() {
    let n = this.from;
    return { next: () => (n > 0 ? { value: n--, done: false } : { value: undefined, done: true }) };
  },
};
for (const n of countdown) console.log(n);
console.log([...countdown], Math.max(...countdown)); // everything that iterates now accepts it
