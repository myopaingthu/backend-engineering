import format, { price, raise } from "./price.js"; // the extension is required

console.log(format(price));
raise();
console.log(format(price)); // live: we see the change made inside the other module

// Built-in modules: use the node: prefix
import { basename } from "node:path"; // imports are hoisted: this runs first anyway
console.log(basename(import.meta.filename));
