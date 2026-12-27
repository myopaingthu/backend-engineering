function taxOf(price) {
  console.log(new Error("the stack right now:").stack.split("\n").slice(0, 4).join("\n"));
  return price * 0.07;
}
function totalOf(price) {
  return price + taxOf(price);
}
console.log(totalOf(100));

// The stack has a size limit. A function that calls itself forever reaches it.
function forever() { return forever(); }
try {
  forever();
} catch (error) {
  console.log(error.name, "-", error.message);
}
