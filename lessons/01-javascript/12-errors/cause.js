async function loadUser(id) {
  try {
    throw new Error("ECONNREFUSED 127.0.0.1:5432"); // pretend the database is down
  } catch (cause) {
    throw new Error(`could not load user ${id}`, { cause });
  }
}
try {
  await loadUser(42);
} catch (error) {
  console.log(error.message);
  console.log("  caused by:", error.cause.message);
}
