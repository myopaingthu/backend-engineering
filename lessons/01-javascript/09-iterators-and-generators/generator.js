function* steps() {
  console.log("  (started)");
  yield "reserve seat";
  console.log("  (resumed)");
  yield "take payment";
}
const it = steps(); // nothing has run yet
console.log(it.next().value);
console.log(it.next().value);
console.log(it.next());
