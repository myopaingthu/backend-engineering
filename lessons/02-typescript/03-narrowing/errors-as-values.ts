type Result<T, E> = { ok: true; value: T } | { ok: false; error: E };

function parseQuantity(text: string): Result<number, "not_a_number" | "out_of_range"> {
  const n = Number(text);
  if (!Number.isInteger(n)) return { ok: false, error: "not_a_number" };
  if (n < 1 || n > 6) return { ok: false, error: "out_of_range" };
  return { ok: true, value: n };
}
for (const text of ["4", "x", "9"]) {
  const r = parseQuantity(text);
  console.log(r.ok ? `book ${r.value}` : `error: ${r.error}`);
}
