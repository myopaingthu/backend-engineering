---
title: "Call stack, heap and references"
summary: "Where your data lives, why changing one variable can change another, and how to copy safely."
minutes: 20
asked: often
---

# 1.3 Call stack, heap and references

A program needs to remember two things: **where it is** (which function is running) and **what it has** (your data). JavaScript uses the **call stack** for the first and the **heap** for the second.

## The call stack

Each time you call a function, the engine puts a **frame** on the stack: its arguments, its local variables, and where to return to. When the function returns, the frame is removed. The last one in is the first one out, like a pile of plates.

```js file=stack.js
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
```
```text output="node stack.js"
Error: the stack right now:
    at taxOf (./stack.js:2:15)
    at totalOf (./stack.js:6:18)
    at ./stack.js:8:13
107
RangeError - Maximum call stack size exceeded
```

Read a stack trace from top to bottom: the top line is where the error happened, and each line below is who called it.

The space around a running function is called its **execution context**. It is created in two steps. First the engine scans the function and sets up its variables (this is why hoisting exists, lesson 1.4). Then it runs the code line by line.

## Values and references

Here is the most useful idea in this lesson:

- A variable holding a **primitive** holds the value itself.
- A variable holding an **object** holds a **reference**: an arrow pointing to the object in the heap.

Copying a variable copies what is inside it. For a primitive you get a second value. For an object you get a second arrow to the *same* object.

```js file=references.js
let a = 10;
let b = a; // copies the value
b = 99;
console.log(a, b);

const cart = { items: ["ticket"] };
const sameCart = cart; // copies the arrow, not the cart
sameCart.items.push("poster");
console.log(cart.items);

// const stops you from replacing the arrow, not from changing the object
cart.owner = "Ada";
console.log(cart.owner);
```
```text output="node references.js"
10 99
[ 'ticket', 'poster' ]
Ada
```

Function arguments work the same way. JavaScript always passes **by value**, and for objects that value is the reference. So a function can change your object, but it cannot replace your variable.

```js file=arguments.js
function change(user) {
  user.name = "changed"; // follows the arrow: the caller sees this
  user = { name: "brand new" }; // moves only the local arrow: the caller does not
}
const user = { name: "original" };
change(user);
console.log(user.name);
```
```text output="node arguments.js"
changed
```

## Copying objects

A **shallow** copy makes a new outer object, but nested objects are still shared. A **deep** copy duplicates everything.

```js file=copying.js
const original = { name: "Concert", venue: { city: "Bangkok" }, date: new Date(0) };

const shallow = { ...original };
shallow.name = "Copy"; // safe: top level is separate
shallow.venue.city = "Yangon"; // not safe: venue is shared
console.log(original.name, original.venue.city);

const deep = structuredClone(original);
deep.venue.city = "Tokyo";
console.log(original.venue.city, deep.date instanceof Date);

// The old trick loses information
const viaJson = JSON.parse(JSON.stringify({ when: new Date(0), missing: undefined, n: NaN }));
console.log(viaJson);
```
```text output="node copying.js"
Concert Yangon
Yangon true
{ when: '1970-01-01T00:00:00.000Z', n: null }
```

`structuredClone` handles dates, maps, sets and even objects that point to themselves. It cannot copy functions, and class instances lose their class.

## Common mistakes

| Mistake | What happens |
| --- | --- |
| `const defaults = {...}` handed to many callers | one caller's change affects all of them |
| Thinking `const` freezes an object | use `Object.freeze` (shallow) if you need that |
| `array.sort()` on data you received | sorts the caller's array. Use `array.toSorted()` |
| Deep recursion over user data | a deeply nested input can overflow the stack |

## Interview questions

### Stack versus heap?
The stack holds function frames: small, ordered, cleaned automatically on return. The heap holds objects that can outlive the function that made them, and the garbage collector cleans it.

### Is JavaScript pass-by-value or pass-by-reference?
Always pass-by-value. For objects, the value is a reference. That is why changing a property inside a function is visible outside, but reassigning the parameter is not.

### Shallow copy versus deep copy?
Spread, `Object.assign` and `slice` copy one level, so nested objects are shared. `structuredClone` copies all levels. `JSON.parse(JSON.stringify(x))` also goes deep but turns dates into strings and drops `undefined` and functions.

### What causes "Maximum call stack size exceeded"?
Too many nested calls, usually recursion without a correct stop condition. Fix the condition, turn the recursion into a loop with your own array as the stack, or split the work with `setImmediate`.

### Does const make an object immutable?
No. It only prevents reassigning the variable. `Object.freeze` blocks changes to the first level.

## Exercises

### Predict the output
```js
const a = [1, 2];
const b = a;
const c = [...a];
b.push(3);
console.log(a.length, c.length, a === b, a === c);
```
<details>
<summary>Show the answer</summary>

`3 2 true false`. `b` is the same array as `a`. `c` was copied before the push.

</details>

### Update without mutation
Write `setCity(user, city)` that returns a new user with `user.address.city` changed, leaving the original untouched.
<details>
<summary>Show the answer</summary>

```js
const setCity = (user, city) => ({ ...user, address: { ...user.address, city } });
```
Copy every level on the path to the change. Other branches can stay shared, because nobody changes them.

</details>

## One-liners
- **References**: "Variables hold primitives directly, but only a reference to objects."
- **Passing**: "JavaScript passes by value, and for objects the value is a reference."
- **Copying**: "Spread is one level deep; structuredClone goes all the way."
- **const**: "const protects the variable, not the object."

## Read more
- [MDN: structuredClone](https://developer.mozilla.org/en-US/docs/Web/API/Window/structuredClone)
