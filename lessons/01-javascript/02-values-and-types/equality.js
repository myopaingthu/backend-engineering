console.log(1 === "1", 1 == "1");
console.log(0 == "", 0 == "0", "" == "0"); // not even consistent with itself
console.log(null == undefined, null == 0);
console.log([] == false, [] == ![]);

// Objects are equal only if they are the same object in memory
console.log({ a: 1 } === { a: 1 });
const a = { n: 1 };
const b = a;
console.log(a === b);

// === has two strange cases. Object.is fixes both
console.log(NaN === NaN, Object.is(NaN, NaN));
console.log(0 === -0, Object.is(0, -0));
