const save = async () => { throw new Error("disk full"); };

async function wrong() {
  try { return save(); } catch { return "handled"; } // returns the promise, already outside
}
async function right() {
  try { return await save(); } catch { return "handled"; }
}
console.log(await wrong().catch((e) => `escaped: ${e.message}`));
console.log(await right());
