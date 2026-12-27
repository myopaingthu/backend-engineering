function createCounter() {
  let count = 0; // normally gone when createCounter returns...
  return {
    add: () => ++count, // ...but these functions still use it, so it stays alive
    read: () => count,
  };
}

const visits = createCounter();
visits.add();
visits.add();
const errors = createCounter(); // a second call makes a second, separate `count`
errors.add();

console.log(visits.read(), errors.read());
console.log(visits.count); // nobody can reach it from outside: it is private
