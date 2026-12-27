const pool = { free: 1, take() { this.free--; }, release() { this.free++; } };

function query(fail) {
  pool.take();
  try {
    if (fail) throw new Error("bad SQL");
    return "rows";
  } finally {
    pool.release(); // without this, each failure loses one connection forever
  }
}
console.log(query(false), "free:", pool.free);
try { query(true); } catch (e) { console.log(e.message, "- free:", pool.free); }
