console.log("1 stack");

setTimeout(() => {
  console.log("5 task");
  Promise.resolve().then(() => console.log("6 microtask made inside the task"));
}, 0);
setTimeout(() => console.log("7 next task"), 0);

Promise.resolve()
  .then(() => console.log("3 microtask"))
  .then(() => console.log("4 microtask made by a microtask"));

console.log("2 stack");
