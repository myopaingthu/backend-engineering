type Step = { name: string; run: () => Promise<void>; undo: () => Promise<void> };

async function runSaga(steps: Step[]): Promise<string> {
  const done: Step[] = [];
  for (const step of steps) {
    try {
      await step.run();
      done.push(step);
      console.log("done:  ", step.name);
    } catch (error) {
      console.log("FAILED:", step.name, "-", (error as Error).message);
      for (const s of done.reverse()) { await s.undo(); console.log("undone:", s.name); }
      return "cancelled";
    }
  }
  return "completed";
}
const ok = async () => {};
console.log(await runSaga([
  { name: "reserve flight", run: ok, undo: ok },
  { name: "reserve hotel", run: ok, undo: ok },
  { name: "charge card", run: async () => { throw new Error("declined"); }, undo: ok },
]));
