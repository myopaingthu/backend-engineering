import { readFileSync, readFile } from "node:fs";
import { readFile as readFileAsync } from "node:fs/promises";

const file = import.meta.filename;

console.log("sync finished:", readFileSync(file, "utf8").length > 0); // blocks everyone
readFile(file, "utf8", (error, text) => console.log("callback finished:", !error && text.length > 0));
console.log("the program goes on");
const text = await readFileAsync(file, "utf8"); // the modern way
console.log("promise finished:", text.length > 0);
