/** npm run lesson            list every lesson
 *  npm run lesson 1.5        show the files of lesson 1.5 and how to run them */
import { readdirSync } from "node:fs";
import { listLessons } from "./lesson-files.mjs";

const wanted = process.argv[2];
const lessons = listLessons();
if (!wanted) {
  let part = "";
  for (const l of lessons) {
    if (l.part !== part) console.log(`\n${(part = l.part)}`);
    console.log(`  ${l.id.padEnd(5)} ${l.title}`);
  }
  console.log("\nOpen one with:  npm run lesson 1.5");
} else {
  const lesson = lessons.find((l) => l.id === wanted);
  if (!lesson) throw new Error(`No lesson ${wanted}. Run "npm run lesson" for the list.`);
  console.log(`${lesson.id} ${lesson.title}\n\nRead:  lessons/${lesson.dir}/README.md${lesson.needs ? `\nNeeds: docker compose up -d   (${lesson.needs})` : ""}\n\nRun:`);
  for (const f of readdirSync(lesson.path).filter((f) => f !== "README.md")) console.log(`  node lessons/${lesson.dir}/${f}`);
}
