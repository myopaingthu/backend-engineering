async function book() {
  console.log("2 before await: still synchronous");
  await null;
  console.log("4 after await: a microtask");
}
console.log("1");
book();
console.log("3 the caller continues");
