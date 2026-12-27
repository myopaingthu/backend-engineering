import { pbkdf2 } from "node:crypto";

const start = performance.now();
const hash = () => new Promise((resolve) =>
  pbkdf2("password", "salt", 300_000, 64, "sha512", () => resolve(performance.now() - start)));

const times = await Promise.all(Array.from({ length: 4 * 2 }, hash));
const firstDone = Math.min(...times);
const lastDone = Math.max(...times);
// Eight hashes, four threads: the second group can only start when the first has finished
console.log("the last took more than 1.5x as long as the first:", lastDone > firstDone * 1.5);
