---
title: "Scope, hoisting and the TDZ"
summary: "Where a variable can be seen, why var is different, and what \"temporal dead zone\" means."
minutes: 20
asked: often
---

# 1.4 Scope, hoisting and the TDZ

**Scope** answers one question: from this line, which variables can I see? JavaScript decides this from *where you wrote the code*, not from how it is called. That is **lexical scope**.

Picture boxes inside boxes. Code in an inner box can look outwards through the walls. Code outside cannot look in.

```js file=scope.js
const shop = "TicketRush"; // module scope: visible in the whole file

function sell() {
  const seat = "A1"; // function scope
  if (seat) {
    const price = 50; // block scope: only inside these { }
    console.log(shop, seat, price); // looks here, then outwards, until found
  }
  console.log(typeof price); // outside the block: does not exist
}
sell();
```
```text output="node scope.js"
TicketRush A1 50
undefined
```

The search from inner to outer scopes is called the **scope chain**. If the name is found nowhere, you get a `ReferenceError`.

## var, let and const

| | `var` | `let` | `const` |
| --- | --- | --- | --- |
| Scope | whole function | block | block |
| Before its line | `undefined` | error | error |
| Reassign | yes | yes | no |
| Declare twice | allowed | error | error |

**Rule for real code:** `const` by default, `let` when you must reassign, never `var`. You still need to understand `var`, because old code and interviewers use it.

## Hoisting

Before running a scope, the engine scans it and registers every declaration. It feels as if declarations move to the top, so people call it **hoisting**. What differs is the starting value.

```js file=hoisting.js
console.log(greet()); // functions are fully ready
console.log(typeof later); // var exists, but holds undefined

try {
  console.log(price); // let exists, but may not be touched yet
} catch (error) {
  console.log(error.name + ":", error.message);
}

function greet() { return "hello"; }
var later = "set now";
let price = 50;
console.log(later, price);
```
```text output="node hoisting.js"
hello
undefined
ReferenceError: Cannot access 'price' before initialization
set now 50
```

The time between entering the scope and reaching the `let` or `const` line is the **temporal dead zone** (TDZ). It exists to help you: using a variable too early is nearly always a bug, and an error is better than a silent `undefined`.

Proof that the variable is registered from the start and not simply missing:

```js file=tdz.js
const name = "outer";
function show() {
  // The inner `name` already owns this scope, so the outer one is hidden
  try { console.log(name); } catch (e) { console.log(e.message); }
  const name = "inner";
  console.log(name);
}
show();
```
```text output="node tdz.js"
Cannot access 'name' before initialization
inner
```

## The classic loop question

```js file=loop.js
for (var i = 0; i < 3; i++) setTimeout(() => console.log("var", i));
for (let j = 0; j < 3; j++) setTimeout(() => console.log("let", j));
```
```text output="node loop.js"
var 3
var 3
var 3
let 0
let 1
let 2
```

With `var` there is one `i` for the whole function. The timers run after the loop ends, and all three read the same `i`, which is now 3. With `let`, each turn of the loop gets its own new `j`. The next lesson explains why the callbacks can still see `j` at all.

## Common mistakes

| Mistake | Fix |
| --- | --- |
| Calling a `const fn = () => {}` above its line | define it first, or use a `function` declaration |
| Forgetting to declare: `total = 5` | an accidental global in old scripts. ES modules are strict and throw |
| Reusing a name in an inner scope by accident | called shadowing. Let your linter warn you |

## Interview questions

### What is hoisting?
Declarations are registered when the scope is created, before any code runs. Function declarations are usable immediately, `var` starts as `undefined`, and `let`, `const` and `class` stay uninitialized until their line, so touching them throws.

### What is the temporal dead zone?
The period from entering a scope until the `let` or `const` declaration is executed. Reading the variable in it throws a ReferenceError. It is about time, not position: a function defined above the line is fine if it is called after it.

### Why does the var loop print 3, 3, 3, and how do you fix it?
`var` creates one variable shared by all callbacks, and they run after the loop is over. Use `let`, which creates a new variable for each iteration. Before ES6, people wrapped the body in a function to get a new scope.

### What is lexical scope?
A function sees the variables from where it was written, not from where it was called. You can find them by reading the source.

### Function declaration versus function expression?
`function f() {}` is hoisted completely, so you can call it earlier in the file. `const f = () => {}` follows the rules of `const`: calling it earlier throws.

## Exercises

### Predict the output
```js
var x = 1;
function run() {
  console.log(x);
  var x = 2;
}
run();
```
<details>
<summary>Show the answer</summary>

`undefined`. The inner `var x` is hoisted inside `run` and hides the outer one, but has no value yet.

</details>

### Fix without let
Make `for (var i = 0; i < 3; i++) setTimeout(() => console.log(i))` print 0, 1, 2 while keeping `var`.
<details>
<summary>Show the answer</summary>

```js
for (var i = 0; i < 3; i++) setTimeout((n) => console.log(n), 0, i);
```
`setTimeout` passes extra arguments to the callback, so each one gets its own copy of the value.

</details>

## One-liners
- **Scope**: "Scope is decided by where code is written, not where it is called."
- **Hoisting**: "Declarations are registered first; only functions are ready to use."
- **TDZ**: "let and const exist from the start of the block but throw until their line runs."
- **Loops**: "let gives every iteration its own variable; var shares one."

## Read more
- [MDN: let and the temporal dead zone](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Statements/let)
