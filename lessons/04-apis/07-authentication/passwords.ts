import { hash, verify } from "@node-rs/argon2";
import { createHash } from "node:crypto";

const a = await hash("correct horse");
const b = await hash("correct horse");
console.log("same password, different hashes:", a !== b); // a random salt is included
console.log(a.split("$").slice(1, 4)); // algorithm and cost are stored with it
console.log(await verify(a, "correct horse"), await verify(a, "wrong"));

const start = performance.now();
for (let i = 0; i < 1000; i++) createHash("sha256").update("x").digest();
const sha256 = (performance.now() - start) / 1000; // average of 1,000 runs
const before = performance.now();
await hash("x");
const argon2 = performance.now() - before;
console.log("argon2 is at least 1000x slower than sha256:", argon2 / sha256 > 1000);
