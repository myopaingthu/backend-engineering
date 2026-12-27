// Pretend this is an API or a database query
async function fetchPage(cursor) {
  const all = ["a", "b", "c", "d", "e"];
  const items = all.slice(cursor, cursor + 2);
  const next = cursor + 2 < all.length ? cursor + 2 : null;
  console.log(`  fetched page at ${cursor}`);
  return { items, next };
}

async function* allBookings() {
  let cursor = 0;
  while (cursor !== null) {
    const page = await fetchPage(cursor);
    yield* page.items; // hand them out one by one
    cursor = page.next;
  }
}

for await (const booking of allBookings()) {
  console.log(booking);
  if (booking === "c") break; // the last page is never fetched
}
