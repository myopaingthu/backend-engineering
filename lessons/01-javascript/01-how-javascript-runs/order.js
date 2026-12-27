console.log("1. normal code runs first");

setTimeout(() => console.log("4. timer: the runtime calls us back"), 0);
Promise.resolve().then(() => console.log("3. promise: before any timer"));

console.log("2. still normal code");
