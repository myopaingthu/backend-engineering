import { randomUUID } from "node:crypto";
import { parseArgs, styleText, inspect } from "node:util";
import { setTimeout as sleep } from "node:timers/promises";

console.log("uuid:", /^[0-9a-f-]{36}$/.test(randomUUID())); // instead of the uuid package
const { values } = parseArgs({ args: ["--port", "8080", "-v"], options: { port: { type: "string" }, verbose: { type: "boolean", short: "v" } } });
console.log({ ...values }); // instead of minimist or yargs, for simple tools
await sleep(5); // instead of a delay package
console.log(typeof fetch, typeof styleText, typeof inspect); // instead of node-fetch and chalk
