/**
 * The README of a lesson is the source of truth for its code.
 *   ```js file=closure.js            -> the block is saved as that file
 *   ```text output="node closure.js" -> the block is filled with what the command really prints
 *
 *   npm run lessons:write [filter]   save files, run them, fill in the outputs
 *   npm run lessons:check [filter]   fail if a file or an output no longer matches (used in CI)
 * Add `fails` when the command is meant to exit with an error.
 * Add `volatile` after output="..." when timings make the text differ on every run.
 */
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { listLessons, root } from "./lesson-files.mjs";

const [mode = "check", filter = ""] = process.argv.slice(2);
const fence = /^```(\w+)([^\n]*)\n([\s\S]*?)^```$/gm;
let failures = 0;
let crashed = [];

const env = {
  ...process.env,
  NO_COLOR: "1",
  NODE_NO_WARNINGS: "1",
  FORCE_COLOR: "0",
  DATABASE_URL: process.env.LESSONS_DATABASE_URL ?? "postgres://app:app@localhost:5432/lessons",
  REDIS_URL: process.env.LESSONS_REDIS_URL ?? "redis://localhost:6379/2",
  PATH: `${join(root, "node_modules/.bin")}:${process.env.PATH}`,
};

function run(command, cwd) {
  const result = spawnSync("sh", ["-c", `${command} 2>&1`], { cwd, env, encoding: "utf8", timeout: 60_000 });
  if (result.error) throw result.error;
  if (result.status !== 0) crashed.push(command);
  return result.stdout.replaceAll(`file://${cwd}`, ".").replaceAll(cwd, ".").replace(/[ \t]+$/gm, "").trimEnd() + "\n";
}

for (const lesson of listLessons()) {
  if (filter && !lesson.dir.includes(filter) && lesson.id !== filter) continue;
  const readmePath = join(lesson.path, "README.md");
  const readme = readFileSync(readmePath, "utf8");
  const problems = [];

  for (const [, , info, body] of readme.matchAll(fence)) {
    const file = info.match(/\bfile=(\S+)/)?.[1];
    if (!file) continue;
    const target = join(lesson.path, file);
    if (mode === "write") writeFileSync(target, body);
    else if (readFileSync(target, "utf8") !== body) problems.push(`${file} differs from the README`);
  }

  const next = readme.replace(fence, (block, lang, info, body) => {
    const command = info.match(/\boutput="([^"]+)"/)?.[1];
    if (!command) return block;
    const actual = run(command, lesson.path);
    const volatile = /\bvolatile\b/.test(info);
    if (mode === "check" && !volatile && actual !== body) problems.push(`"${command}" printed:\n${actual}`);
    return `\`\`\`${lang}${info}\n${mode === "write" ? actual : body}\`\`\``;
  });
  if (mode === "write" && next !== readme) writeFileSync(readmePath, next);

  // An example that crashes is a broken example, unless the block says `fails`.
  for (const command of crashed) {
    if (!new RegExp(`output="${command.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"[^\\n]*\\bfails\\b`).test(readme)) problems.push(`"${command}" exited with an error`);
  }
  crashed = [];
  console.log(`${problems.length ? "FAIL" : "ok  "} ${lesson.id.padEnd(5)} ${lesson.title}`);
  for (const p of problems) console.log(`     ${p.replaceAll("\n", "\n     ")}`);
  failures += problems.length;
}
process.exit(failures ? 1 : 0);
