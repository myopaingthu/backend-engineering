type Page<T> = { items: T[]; nextCursor: string | null };

async function fetchAll<T>(load: (cursor: string | null) => Promise<Page<T>>): Promise<T[]> {
  const all: T[] = [];
  let cursor: string | null = null;
  do {
    const page: Page<T> = await load(cursor);
    all.push(...page.items);
    cursor = page.nextCursor;
  } while (cursor);
  return all;
}
const names = await fetchAll(async (c) =>
  c === null ? { items: ["a", "b"], nextCursor: "2" } : { items: ["c"], nextCursor: null });
console.log(names);
