const name = "outer";
function show() {
  // The inner `name` already owns this scope, so the outer one is hidden
  try { console.log(name); } catch (e) { console.log(e.message); }
  const name = "inner";
  console.log(name);
}
show();
