import legacy from "./legacy.cjs"; // module.exports becomes the default import
console.log(legacy.version);

import { createRequire } from "node:module"; // when you truly need require
const require = createRequire(import.meta.url);
console.log(require("./legacy.cjs") === legacy);
