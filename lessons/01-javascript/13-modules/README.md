---
title: "Modules, ESM and CommonJS"
summary: "The two module systems, how they differ, and how to live with both."
minutes: 15
asked: sometimes
---

# 1.13 Modules, ESM and CommonJS

A **module** is a file with its own scope. It shares only what it exports. JavaScript got an official system in 2015, but Node existed since 2009 and had already built its own. So today there are two.

| | CommonJS (CJS) | ES modules (ESM) |
| --- | --- | --- |
| Syntax | `require()` / `module.exports` | `import` / `export` |
| Loading | synchronous, while running | parsed first, then linked, then run |
| Imports are | a copy of a reference | **live** views of the export |
| Top-level `await` | no | yes |
| `__dirname` | yes | `import.meta.dirname` |
| File is ESM if | | `.mjs`, or `"type": "module"` in package.json |

**For new projects, choose ESM.** It is the standard, and browsers, Node and tools all support it.

```js file=price.js
export let price = 50;
export const raise = () => { price += 10; };
export default function format(n) { return `$${n}`; }
```
```js file=main.js
import format, { price, raise } from "./price.js"; // the extension is required

console.log(format(price));
raise();
console.log(format(price)); // live: we see the change made inside the other module

// Built-in modules: use the node: prefix
import { basename } from "node:path"; // imports are hoisted: this runs first anyway
console.log(basename(import.meta.filename));
```
```text output="node main.js"
$50
$60
main.js
```

## Each module runs once

The first import runs the file. Later imports get the same finished module. That makes a module a natural **singleton**, a single shared instance, which is how most apps share a database pool:

```js file=pool.js
console.log("(pool created)");
export const pool = { id: 1 };
```
```js file=shared.js
import { pool as a } from "./pool.js";
const { pool: b } = await import("./pool.js"); // dynamic import: load only when needed
console.log(a === b);
```
```text output="node shared.js"
(pool created)
true
```

`import()` is a function that returns a promise. Use it for optional features or to choose a file at run time.

## Using them together

ESM can import CommonJS packages. The other way, `require()` of an ES module, works in current Node versions as long as the module has no top-level `await`.

```js file=legacy.cjs
module.exports = { version: "1.0" };
```
```js file=interop.js
import legacy from "./legacy.cjs"; // module.exports becomes the default import
console.log(legacy.version);

import { createRequire } from "node:module"; // when you truly need require
const require = createRequire(import.meta.url);
console.log(require("./legacy.cjs") === legacy);
```
```text output="node interop.js"
1.0
true
```

## Circular imports

If A imports B and B imports A, one of them runs before the other is ready. In ESM you get "Cannot access 'x' before initialization". The fix is a design fix: move the shared part into a third file that both import.

## Interview questions

### What are the main differences between CommonJS and ES modules?
`require` is a normal function that loads files synchronously while the code runs. `import` is static: the engine reads all imports first, which allows tree shaking, live bindings and top-level await. ESM is the standard and always strict.

### What is tree shaking?
Bundlers remove exports that nobody imports. It works because ESM imports are static and can be analysed without running the code. It matters for browsers and serverless functions, less for normal servers.

### Why is a module a singleton?
The runtime caches modules by URL, so the code runs once and all importers share the same exports. That is useful for a connection pool. In tests it means shared state between test cases.

### How do you solve a circular dependency?
Extract the shared code into a separate module, or pass the dependency in as an argument. A cycle usually means two modules are really one, or that a third is missing.

## Exercises

### Predict the output
`a.js`: `console.log("a"); import "./b.js";` and `b.js`: `console.log("b");`. What does `node a.js` print?
<details>
<summary>Show the answer</summary>

`b`, then `a`. Imports are resolved and run before the body of the importing module, wherever they are written.

</details>

## One-liners
- **ESM vs CJS**: "ESM is static and standard; CommonJS is dynamic and older."
- **Live**: "ES imports are live bindings, not copies."
- **Singleton**: "A module runs once, so it is a natural place for a shared pool."

## Read more
- [Node.js: ECMAScript modules](https://nodejs.org/api/esm.html)
