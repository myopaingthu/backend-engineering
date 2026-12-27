import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const root = dirname(dirname(fileURLToPath(import.meta.url)));

const value = (text) => (text.startsWith('"') ? JSON.parse(text) : text);

/** Every lesson in order, with its frontmatter. The folder numbers give the id: 01-x/05-y is 1.5 */
export function listLessons() {
  const base = join(root, "lessons");
  const folders = (dir) => readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort();
  return folders(base).flatMap((part) =>
    folders(join(base, part)).filter((name) => existsSync(join(base, part, name, "README.md"))).map((name) => {
      const path = join(base, part, name);
      const [, front, body] = readFileSync(join(path, "README.md"), "utf8").match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
      const meta = Object.fromEntries(front.split("\n").map((l) => [l.slice(0, l.indexOf(":")), value(l.slice(l.indexOf(":") + 1).trim())]));
      return { id: `${Number(part.slice(0, 2))}.${Number(name.slice(0, 2))}`, part, dir: `${part}/${name}`, path, body, ...meta };
    }));
}
