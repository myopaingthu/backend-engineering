---
title: "npm, versions and safe dependencies"
summary: "package.json, what ^1.2.3 allows, why the lockfile matters, and how to choose a library."
minutes: 15
asked: sometimes
---

# 3.3 npm, versions and safe dependencies

`package.json` describes your project. `package-lock.json` records the exact version of every package that was installed, including the packages of your packages. The first says what you *accept*, the second what you *have*.

## Semantic versioning

A version has three numbers: `MAJOR.MINOR.PATCH`.

- **PATCH** 1.2.3 → 1.2.**4**: a bug was fixed
- **MINOR** 1.2.3 → 1.**3**.0: something was added, old code still works
- **MAJOR** 1.2.3 → **2**.0.0: something may break

| You write | You accept |
| --- | --- |
| `1.2.3` | exactly this |
| `~1.2.3` | 1.2.x, patches only |
| `^1.2.3` | 1.x.x from 1.2.3 up: the default |
| `^0.2.3` | 0.2.x only: before 1.0, a minor version may break things |

This is a promise by humans, not a guarantee. Tests are your real protection.

## install or ci?

- `npm install` may update the lockfile within the allowed ranges. Use it when you add or update a package.
- `npm ci` installs exactly what the lockfile says and fails if it does not match package.json. Use it in CI and Docker.

Always commit the lockfile. Without it, two colleagues, or your laptop and production, can run different code.

## Kinds of dependencies

| Section | For |
| --- | --- |
| `dependencies` | needed when the app runs: express, pg |
| `devDependencies` | only for development: typescript, vitest. Skipped by `npm ci --omit=dev` |
| `peerDependencies` | "the app must bring this itself", used by plugins |

A nice example: since version 6, BullMQ lists `ioredis` as an optional peer dependency, so *you* install the Redis client.

## Choosing a package

Every dependency is code by strangers that runs with your permissions. Ask before installing:

1. **Do I need it?** Node has a lot built in: `fetch`, `crypto.randomUUID`, `node:test`, `structuredClone`, `util.parseArgs`, `--env-file`, `--watch`.
2. **Is it alive?** Look at the date of the last release, open issues, and more than one maintainer.
3. **What does it bring?** `npm ls` shows the tree. Ten lines of your own code can be better than 40 packages.
4. **Types, license, ES modules?**

```js file=built-ins.js
import { randomUUID } from "node:crypto";
import { parseArgs, styleText, inspect } from "node:util";
import { setTimeout as sleep } from "node:timers/promises";

console.log("uuid:", /^[0-9a-f-]{36}$/.test(randomUUID())); // instead of the uuid package
const { values } = parseArgs({ args: ["--port", "8080", "-v"], options: { port: { type: "string" }, verbose: { type: "boolean", short: "v" } } });
console.log({ ...values }); // instead of minimist or yargs, for simple tools
await sleep(5); // instead of a delay package
console.log(typeof fetch, typeof styleText, typeof inspect); // instead of node-fetch and chalk
```
```text output="node built-ins.js"
uuid: true
{ port: '8080', verbose: true }
function function function
```

## Supply chain attacks

Attackers publish packages with nearly the same name (`expres`), or take over the account of a maintainer and publish a poisoned update. OWASP's 2025 list has a category for this: *Software Supply Chain Failures*. Your defences:

- commit the lockfile and use `npm ci`
- let Dependabot or Renovate propose updates, and wait some days before taking brand-new versions
- run `npm audit` in CI, and look at what is reachable, not only at the count
- turn off install scripts where possible (`npm ci --ignore-scripts`) and allow only the ones you need
- never put npm tokens or secrets into images or repositories

## Interview questions

### What does ^1.2.3 mean?
At least 1.2.3 and below 2.0.0. The tilde, `~1.2.3`, allows only patches, below 1.3.0. For versions below 1.0, the caret allows only patches as well.

### Why commit package-lock.json?
So that every install gives the same tree everywhere, with checksums that detect changed packages. In CI, `npm ci` installs exactly that.

### dependencies versus devDependencies?
Dependencies are needed at run time. Dev dependencies are for building and testing and are left out of the production image, which makes it smaller and reduces the attack surface.

### How do you reduce the risk of dependencies?
Use few, prefer built-ins, lock versions, update regularly with automation and tests, delay very fresh releases, scan for known problems, and disable install scripts.

### npm, pnpm or yarn?
All use the same registry. pnpm stores each version once on disk and links to it, so it is fast, saves space, and stops you from importing packages you did not declare. npm comes with Node and is fine for most projects.

## Exercises

### Which versions match?
Given `^2.4.1`, which are accepted: `2.4.0`, `2.4.9`, `2.10.0`, `3.0.0`?
<details>
<summary>Show the answer</summary>

`2.4.9` and `2.10.0`. Versions compare as numbers, so 2.10 is newer than 2.4.

</details>

## One-liners
- **Semver**: "Major may break, minor adds, patch fixes; the caret stays below the next major."
- **Lockfile**: "package.json is what I accept, the lockfile is what I have."
- **CI**: "npm ci in pipelines, always."
- **Dependencies**: "Every dependency is someone else's code running with my permissions."

## Read more
- [npm: About semantic versioning](https://docs.npmjs.com/about-semantic-versioning)
