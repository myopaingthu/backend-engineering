const parsed: unknown = JSON.parse('{"price": 50}');

// @ts-expect-error: unknown must be checked before use
parsed.price;

if (typeof parsed === "object" && parsed !== null && "price" in parsed) {
  console.log("safe to use:", parsed.price);
}

const loose: any = "text";
try {
  loose.toFixed(2); // no complaint from the checker, and then...
} catch (e) {
  console.log((e as Error).message);
}
