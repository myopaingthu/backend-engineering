import { pool as a } from "./pool.js";
const { pool: b } = await import("./pool.js"); // dynamic import: load only when needed
console.log(a === b);
