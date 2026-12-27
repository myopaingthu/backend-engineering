Function.prototype.myBind = function (thisArg, ...fixed) {
  const fn = this; // the function that .myBind was called on
  return function (...rest) {
    return fn.call(thisArg, ...fixed, ...rest);
  };
};

function describe(greeting, mark) { return `${greeting}, ${this.name}${mark}`; }
const hello = describe.myBind({ name: "Ada" }, "Hello");
console.log(hello("!"));
