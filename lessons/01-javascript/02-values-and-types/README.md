---
title: "Values, types and equality"
summary: "The eight types, why typeof null is \"object\", and how == and === really decide."
minutes: 20
asked: often
---

# 1.2 Values, types and equality

Every piece of data in JavaScript is a **value**, and every value has a **type**. There are only eight.

| Type | Example | Notes |
| --- | --- | --- |
| `string` | `"hi"` | text |
| `number` | `42`, `3.14`, `NaN` | one type for whole numbers and decimals |
| `bigint` | `10n` | whole numbers of any size |
| `boolean` | `true` | |
| `undefined` | `undefined` | "no value was given" |
| `null` | `null` | "deliberately empty" |
| `symbol` | `Symbol("id")` | a unique label |
| `object` | `{}`, `[]`, functions, dates | everything else |

The first seven are **primitives**: simple values that can never be changed, only replaced. Objects are containers whose contents can change. Variables do not have types in JavaScript, only values do, so `let x = 1; x = "one"` is legal.

```js file=types.js
console.log(typeof "hi", typeof 42, typeof 10n, typeof true, typeof undefined, typeof Symbol());
console.log(typeof {}, typeof [], typeof (() => {}));

// Two answers that are famously odd
console.log(typeof null, "<- a mistake from 1995 that can never be fixed");
console.log(typeof NaN, "<- NaN means 'not a valid number' but is of type number");

// So check properly
console.log(Array.isArray([]), null === null, Number.isNaN(NaN));
```
```text output="node types.js"
string number bigint boolean undefined symbol
object object function
object <- a mistake from 1995 that can never be fixed
number <- NaN means 'not a valid number' but is of type number
true true true
```

## Truthy and falsy

`if (x)` turns `x` into a boolean. Only these are **falsy**: `false`, `0`, `-0`, `0n`, `""`, `null`, `undefined`, `NaN`. Everything else is truthy, including `"0"`, `[]` and `{}`.

This causes a very common bug. A user sets a discount of `0`, and your default replaces it:

```js file=defaults.js
const settings = { discount: 0, name: "" };

console.log(settings.discount || 10); // 10: wrong, 0 is falsy
console.log(settings.discount ?? 10); // 0: right, ?? only replaces null and undefined

const user = { profile: null };
console.log(user.profile?.city); // undefined instead of a crash
console.log(user.profile?.city ?? "unknown");
```
```text output="node defaults.js"
10
0
undefined
unknown
```

Remember it as: `||` asks "is it falsy?", `??` asks "is it missing?".

## == and ===

`===` compares type and value with no conversion. `==` converts first, following rules that are hard to remember.

```js file=equality.js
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
```
```text output="node equality.js"
false true
true true false
true false
true true
false
true
false true
true false
```

**Rule for real code:** always use `===`. The one accepted exception is `x == null`, which is a short way to check for `null` or `undefined` together.

## Numbers and money

Every `number` is a 64-bit floating point value, as in most languages. Decimals like 0.1 have no exact form in binary, and whole numbers are only exact up to about 9 quadrillion.

```js file=numbers.js
console.log(0.1 + 0.2, 0.1 + 0.2 === 0.3);
console.log(Number.MAX_SAFE_INTEGER, 9007199254740992 === 9007199254740993);

// Money: count cents, as whole numbers
const totalCents = 1999 * 3;
console.log((totalCents / 100).toFixed(2));

// Turning text into numbers
console.log(Number("42"), Number(""), Number("4px"), Number.parseInt("4px", 10));
```
```text output="node numbers.js"
0.30000000000000004 false
9007199254740991 true
59.97
42 0 NaN 4
```

Two production lessons hide here. Store money as integer cents. And send large database ids as **strings** in JSON: PostgreSQL's `bigint` can be larger than a safe number, which is why the `pg` library returns those columns as strings.

## In TicketRush
Prices are `price_cents` integers, and ids travel as strings. See the [bookings service](../../../app/src/modules/bookings/service.ts).

## Common mistakes

| Mistake | Do this instead |
| --- | --- |
| `if (count)` when 0 is valid | `if (count !== undefined)` or `count ?? fallback` |
| `x === NaN` | `Number.isNaN(x)` |
| `typeof x === "object"` to find objects | also check `x !== null` |
| Adding prices as decimals | whole numbers of cents |

## Interview questions

### What is the difference between == and ===?
`===` checks type and value without converting. `==` converts the operands first, which gives surprises such as `0 == ""` being true while `"" == "0"` is false. I use `===` everywhere, except `x == null` to catch both null and undefined.

### What is the difference between null and undefined?
`undefined` is what the language gives you when nothing was set: a missing argument, a missing property, a function without `return`. `null` is a value a programmer chooses to say "empty on purpose". In JSON, `undefined` properties disappear and `null` is kept.

### Why is 0.1 + 0.2 not 0.3?
Numbers are IEEE 754 doubles, and 0.1 and 0.2 have no exact binary form, so tiny errors add up. For money, use integer cents or a decimal type in the database.

### What is the difference between || and ??
`||` falls back on any falsy value, including `0` and `""`. `??` falls back only on `null` and `undefined`, so it is the right choice for defaults.

### Why is typeof null "object"?
A bug in the first version of JavaScript. Fixing it would break existing websites, so it stays.

## Exercises

### Write isPlainObject
Return `true` for `{}` and `{a: 1}`, and `false` for `null`, arrays, dates and strings.
<details>
<summary>Show the answer</summary>

```js
function isPlainObject(x) {
  if (typeof x !== "object" || x === null) return false;
  const proto = Object.getPrototypeOf(x);
  return proto === Object.prototype || proto === null;
}
```

</details>

### Find the bug
```js
function setVolume(v) { player.volume = v || 50; }
```
<details>
<summary>Show the answer</summary>

`setVolume(0)` sets the volume to 50, because `0` is falsy. Use `v ?? 50`.

</details>

## One-liners
- **Types**: "Seven primitives plus object; variables have no type, values do."
- **Equality**: "Triple equals never converts, so it never surprises me."
- **Defaults**: "|| replaces falsy values, ?? replaces only missing ones."
- **Money**: "I store money as integer cents because floats cannot represent 0.1 exactly."

## Read more
- [MDN: Equality comparisons and sameness](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Equality_comparisons_and_sameness)
