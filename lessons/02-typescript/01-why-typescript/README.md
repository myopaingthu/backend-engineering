---
title: "What TypeScript is and how it runs"
summary: "Types are notes for the checker. They disappear before your code runs, and that explains most confusion."
minutes: 15
asked: often
---

# 2.1 What TypeScript is and how it runs

TypeScript is JavaScript plus **types**: notes that say what kind of value goes where. A program called the checker reads the notes and tells you about mistakes *before* the code runs. Then the notes are removed, and plain JavaScript runs.

Think of a building plan. The architect marks which walls carry weight, and an inspector checks the plan. The finished house has no writing on its walls.

```ts file=first.ts
type Ticket = { event: string; priceCents: number };

function total(tickets: Ticket[]): number {
  return tickets.reduce((sum, t) => sum + t.priceCents, 0);
}
console.log(total([{ event: "Jazz", priceCents: 5000 }, { event: "Rock", priceCents: 7000 }]));

// @ts-expect-error: the checker catches the typo before any user does
total([{ event: "Jazz", pricecents: 5000 }]);
```
```text output="node first.ts"
12000
```

`@ts-expect-error` tells the checker "I know the next line is wrong". The lessons use it to show mistakes while the project still compiles.

## Two separate jobs

| Job | Who does it | When |
| --- | --- | --- |
| **Check** the types | `tsc --noEmit`, your editor | while you write, and in CI |
| **Run** the code | Node, after removing the types | at run time |

Current Node versions run `.ts` files directly by **stripping** the types: it replaces them with spaces. It does not check anything. That is why the repository has a separate `npm run typecheck`.

```ts file=no-check.ts
// Node runs this happily although the type is wrong: it only strips the notes
// @ts-expect-error: a string is not a number
const age: number = "forty";
console.log(typeof age);
```
```text output="node no-check.ts"
string
```

Stripping works only for syntax that can be erased. `enum`, `namespace` with code, and constructor parameter properties create real JavaScript, so they need a build step. The option `erasableSyntaxOnly` makes the checker forbid them. Use a union of strings where you would have used an enum.

## Types are gone at run time

This is the most important consequence. A type cannot check data that arrives from outside.

```ts file=erased.ts
type User = { name: string; age: number };

const body = '{"name":"Ada"}'; // from a client. No age!
const user = JSON.parse(body) as User; // "as" is a promise you make, not a check
console.log(user.age); // the type says number
```
```text output="node erased.ts"
undefined
```

Data from requests, databases, files and other APIs must be validated by real code. Lesson 2.6 does this with Zod.

## Shapes, not names

Languages like Java and C# compare types by name. TypeScript compares by **shape**: if an object has the needed properties, it fits. This is **structural typing**.

```ts file=structural.ts
type HasName = { name: string };
const greet = (x: HasName) => `Hello ${x.name}`;

class Dog { name = "Rex"; bark() {} }
console.log(greet(new Dog())); // Dog never mentioned HasName, but it fits
console.log(greet({ name: "Ada", ...{ age: 36 } })); // extra properties are fine

// Except when you write the object directly: extra keys are then probably typos
// @ts-expect-error: 'nmae' does not exist in type HasName
greet({ name: "Ada", nmae: "Ada" });
```
```text output="node structural.ts"
Hello Rex
Hello Ada
```

## Interview questions

### Why use TypeScript?
It finds a class of bugs before running: typos, missing fields, forgotten null checks. It also documents the code, makes refactoring safe in large projects, and gives the editor accurate completion. The cost is some extra writing and a tool to configure.

### Does TypeScript make programs safe at run time?
No. Types are erased. Values from outside must be validated at run time, for example with Zod. A cast with `as` changes nothing in the running program.

### What is structural typing?
Compatibility is decided by shape, not by declared name. An object fits a type if it has at least the required properties. The benefit is flexibility. The risk is mixing values with the same shape but a different meaning, such as a user id and an order id, which branded types solve.

### Can Node run TypeScript directly?
Yes, current versions strip the types and run the file. Node does no type checking and does not support syntax that generates code, such as enums. So I still run `tsc --noEmit` in CI.

### What changed with TypeScript 7?
The compiler was ported to native code (Go) and is many times faster on large projects. The language itself works the same.

## Exercises

### Will it compile? Will it run?
```ts
const port: number = process.env.PORT;
```
<details>
<summary>Show the answer</summary>

It does not compile, because environment variables are `string | undefined`. Node would still run it after stripping, and `port` would be a string or `undefined`. Convert and validate: `Number(process.env.PORT ?? 3000)`.

</details>

## One-liners
- **TypeScript**: "A checker for JavaScript: types help before the program runs and are gone when it runs."
- **Boundary**: "Types describe data; only validation proves it."
- **Structural**: "TypeScript compares shapes, not names."
- **as**: "A cast is me promising something, not the compiler checking it."

## Read more
- [TypeScript handbook](https://www.typescriptlang.org/docs/handbook/intro.html)
- [Node.js: Running TypeScript natively](https://nodejs.org/en/learn/typescript/run-natively)
