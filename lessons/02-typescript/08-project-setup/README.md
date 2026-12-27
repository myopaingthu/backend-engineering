---
title: "tsconfig and a professional setup"
summary: "The options that matter, and the checks that run before every merge."
minutes: 15
asked: sometimes
---

# 2.8 tsconfig and a professional setup

A `tsconfig.json` has over a hundred options. You need to understand about ten. This is the file used by this repository:

```jsonc
{
  "compilerOptions": {
    "target": "ES2024",            // the newest syntax your Node version understands
    "module": "NodeNext",          // use Node's real module rules
    "strict": true,                // never start a project without it
    "noUncheckedIndexedAccess": true, // list[0] may be undefined
    "noImplicitOverride": true,

    "noEmit": true,                // only check: Node runs the .ts files itself
    "allowImportingTsExtensions": true, // import "./pool.ts"
    "erasableSyntaxOnly": true,    // forbid enums and other syntax that needs a build
    "verbatimModuleSyntax": true,  // type imports must say `import type`
    "skipLibCheck": true           // do not check the .d.ts files of packages: faster
  }
}
```

## What strict turns on

`strict` is a group. The two members you feel every day:

- **`strictNullChecks`**: `null` and `undefined` are not part of every type. Without it, half of the benefit of TypeScript is gone.
- **`noImplicitAny`**: a parameter without a type is an error, not a silent `any`.

```ts file=strict.ts
const users = new Map([["1", { name: "Ada" }]]);
const user = users.get("2"); // { name: string } | undefined

// @ts-expect-error: 'user' is possibly 'undefined'. Without strict, this crashes in production
const crash = () => user.name;

console.log(user?.name ?? "no such user");
```
```text output="node strict.ts"
no such user
```

## Import types explicitly

When Node strips types, it must know which imports exist only for the checker. Say so:

```ts
import { pool, type Db } from "./pool.ts"; // pool is real, Db is only a type
import type { Request } from "express";    // the whole line disappears
```

## Run directly or build?

| | Run `.ts` directly | Build with `tsc` |
| --- | --- | --- |
| Good for | services, scripts, workers | published packages, older Node versions, decorators |
| Needs | recent Node, erasable syntax | an output folder and source maps |

A package for others should ship `.js` files plus `.d.ts` type files, because Node does not strip types inside `node_modules`.

## The tools around it

| Job | Popular choices |
| --- | --- |
| Lint (find suspicious code) | ESLint with typescript-eslint, Biome, Oxlint |
| Format | Prettier, Biome |
| Test | Vitest, the built-in `node:test`, Jest in older projects |
| Run with watch | `node --watch app.ts`, or `tsx` for non-erasable syntax |
| Monorepo | npm or pnpm workspaces, Turborepo, Nx |

If you enable one lint rule, make it `@typescript-eslint/no-floating-promises`. It finds forgotten `await`s, which are the most common serious bug in Node code.

A pull request should pass four gates: **typecheck, lint, test, build**. See [the workflow of this repository](../../../.github/workflows/ci.yml).

## Interview questions

### Which tsconfig options do you always enable?
`strict`, `noUncheckedIndexedAccess`, and `module: NodeNext` for Node services. For code that Node runs directly, also `erasableSyntaxOnly` and `verbatimModuleSyntax`.

### How would you bring TypeScript to a large JavaScript project?
Step by step. Allow JS and TS together with `allowJs`, rename files starting with the shared, central ones, forbid new `any`, and turn on strict options one by one. Validate data at the borders early, because that is where most wrong types come from.

### What are .d.ts files?
Files with only types that describe JavaScript code. Packages ship them, or the community publishes them under `@types/...`.

### What does skipLibCheck do?
It skips checking the declaration files of dependencies. Builds are faster, and you are not blocked by conflicts between packages that you cannot fix. Your own code is still fully checked.

## Exercises

### Start a project from zero
Create a folder with a strict TypeScript file that Node runs directly.
<details>
<summary>Show the answer</summary>

```bash
npm init -y && npm pkg set type=module
npm install -D typescript @types/node
echo 'const x: number = 1; console.log(x);' > app.ts
node app.ts        # runs
npx tsc --noEmit   # checks (after adding the tsconfig above)
```

</details>

## One-liners
- **strict**: "strict is the starting point, not an extra."
- **Indexing**: "noUncheckedIndexedAccess makes array access honest."
- **Gates**: "Typecheck, lint, test and build run on every pull request."

## Read more
- [TypeScript: TSConfig reference](https://www.typescriptlang.org/tsconfig/)
