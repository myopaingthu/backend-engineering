/** Writes the list of lessons into README.md, between the two markers. Run it with `npm run readme:index`. */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { listLessons, root } from "./lesson-files.mjs";

const names = { "01": "JavaScript", "02": "TypeScript", "03": "Node.js core", "04": "Building APIs", "05": "Essential backend libraries", "06": "Advanced backend engineering", "07": "Microservices and events", "08": "Interview room" };
let part = "", out = "";
for (const l of listLessons()) {
  if (l.part !== part) { part = l.part; out += `\n### ${Number(part.slice(0, 2))}. ${names[part.slice(0, 2)]}\n\n| | Lesson | What you learn |\n| --- | --- | --- |\n`; }
  out += `| ${l.id} | [${l.title}](lessons/${l.dir}/README.md) | ${l.summary.replaceAll("|", "\\|")} |\n`;
}
const path = join(root, "README.md");
writeFileSync(path, readFileSync(path, "utf8").replace(/(<!-- lessons -->\n)[\s\S]*(<!-- \/lessons -->)/, (_, a, b) => `${a}${out}\n${b}`));
