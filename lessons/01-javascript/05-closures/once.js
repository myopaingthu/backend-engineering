function once(fn) {
  let called = false;
  let result;
  return (...args) => {
    if (!called) { called = true; result = fn(...args); }
    return result;
  };
}
const connect = once(() => { console.log("connecting..."); return "connection"; });
connect();
console.log(connect());
