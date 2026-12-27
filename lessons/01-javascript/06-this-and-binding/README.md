---
title: "this, call, apply and bind"
summary: "The value of this depends on how a function is called. Four rules cover every case."
minutes: 20
asked: often
---

# 1.6 this, call, apply and bind

Most variables follow lexical scope: you find them by reading the code. `this` is the exception. In a normal function, `this` is decided **at the moment of the call**. Ask "what is to the left of the dot?".

## The four rules, strongest first

```js file=rules.js
function whoAmI() { return this?.name ?? String(this); }

const user = { name: "Ada", whoAmI };

// 1. new: `this` is the fresh object
function User(name) { this.name = name; }
console.log(new User("Grace").name);

// 2. call / apply / bind: you choose
console.log(whoAmI.call({ name: "Linus" }));

// 3. object before the dot
console.log(user.whoAmI());

// 4. a plain call: undefined (in modules and strict mode)
const lost = user.whoAmI;
console.log(lost());
```
```text output="node rules.js"
Grace
Linus
Ada
undefined
```

Rule 4 is where bugs come from. The function did not change. Only the way it was called did.

## Losing this

Whenever you hand a method to someone else, they call it later without the dot.

```js file=losing-this.js
class Mailer {
  from = "tickets@example.com";
  send(to) { return `${this.from} -> ${to}`; }
}
const mailer = new Mailer();
const people = ["ada", "bob"];

try {
  people.map(mailer.send); // map calls send("ada"), not mailer.send("ada")
} catch (error) {
  console.log(error.message);
}

console.log(people.map((p) => mailer.send(p))); // fix 1: wrap it
console.log(people.map(mailer.send.bind(mailer))); // fix 2: bind it
```
```text output="node losing-this.js"
Cannot read properties of undefined (reading 'from')
[ 'tickets@example.com -> ada', 'tickets@example.com -> bob' ]
[ 'tickets@example.com -> ada', 'tickets@example.com -> bob' ]
```

## Arrow functions have no this of their own

An arrow function takes `this` from the code around it, like any other variable. You cannot change it with `call` or `bind`. That makes arrows ideal for callbacks, and wrong for object methods.

```js file=arrows.js
const timer = {
  seconds: 0,
  start() {
    // the arrow uses the `this` of start(), which is timer
    [1, 2, 3].forEach(() => { this.seconds++; });
    return this.seconds;
  },
  broken: () => typeof this, // no surrounding method: `this` of the module
};
console.log(timer.start(), timer.broken());
```
```text output="node arrows.js"
3 undefined
```

## call, apply, bind

| | Calls now? | Arguments |
| --- | --- | --- |
| `fn.call(obj, a, b)` | yes | one by one |
| `fn.apply(obj, [a, b])` | yes | as an array |
| `fn.bind(obj, a)` | no, returns a new function | can fix the first ones |

Memory aid: **a**pply takes an **a**rray, and **b**ind is for later, **b**ecause it returns a function.

Interviewers often ask you to write `bind`:

```js file=my-bind.js
Function.prototype.myBind = function (thisArg, ...fixed) {
  const fn = this; // the function that .myBind was called on
  return function (...rest) {
    return fn.call(thisArg, ...fixed, ...rest);
  };
};

function describe(greeting, mark) { return `${greeting}, ${this.name}${mark}`; }
const hello = describe.myBind({ name: "Ada" }, "Hello");
console.log(hello("!"));
```
```text output="node my-bind.js"
Hello, Ada!
```

## Common mistakes

| Mistake | Fix |
| --- | --- |
| `app.get("/", controller.list)` where `list` uses `this` | `(req, res) => controller.list(req, res)` |
| `setTimeout(obj.method, 100)` | `setTimeout(() => obj.method(), 100)` |
| Arrow function as an object method | normal method syntax |
| `emitter.off("x", fn.bind(o))` | bind creates a new function each time. Keep the first one in a variable |

Many backend teams avoid the whole topic by writing plain functions in modules, as TicketRush does. You still meet `this` in classes, NestJS and older libraries.

## Interview questions

### How is the value of this decided?
By how the function is called, in this order: `new` gives the new object, `call`/`apply`/`bind` give what I pass, `obj.method()` gives `obj`, and a plain call gives `undefined` in strict mode. Arrow functions ignore all of this and use the surrounding `this`.

### What is the difference between call, apply and bind?
`call` and `apply` run the function immediately, with separate arguments or an array. `bind` returns a new function with `this` fixed forever.

### Why does a class method break when passed as a callback?
Because the callback is called without the object in front of it, so `this` is `undefined`. Wrap it in an arrow function, bind it in the constructor, or define it as an arrow class field.

### Arrow versus normal function?
Arrows have no own `this`, `arguments`, `prototype` or `super`, and cannot be used with `new`. I use arrows for callbacks and normal functions or methods when `this` should be the object.

## Exercises

### Predict the output
```js
const obj = { n: 1, get() { return this.n; } };
const get = obj.get;
console.log(obj.get(), (0, obj.get) === get);
console.log(get.call({ n: 5 }), get.bind({ n: 6 }).call({ n: 7 }));
```
<details>
<summary>Show the answer</summary>

`1 true`, then `5 6`. A bound function ignores a later `call`.

</details>

### Fix the class two ways
```js
class Counter { n = 0; inc() { this.n++; } }
const c = new Counter();
button.on("click", c.inc);
```
<details>
<summary>Show the answer</summary>

`button.on("click", () => c.inc())`, or define the method as a field: `inc = () => { this.n++; }`. The second creates one function per instance.

</details>

## One-liners
- **this**: "Look at how the function is called, not where it is defined."
- **Arrow**: "An arrow function takes this from its surroundings and cannot be rebound."
- **bind**: "call and apply run now; bind gives me a function for later."

## Read more
- [MDN: this](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/this)
