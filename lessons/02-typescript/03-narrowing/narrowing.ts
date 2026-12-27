function format(value: string | number | Date | null): string {
  if (value === null) return "nothing"; // removes null
  if (typeof value === "string") return value.toUpperCase(); // string here
  if (value instanceof Date) return value.toISOString().slice(0, 10); // Date here
  return value.toFixed(2); // only number is left
}
console.log(format(null), format("abc"), format(new Date(0)), format(3));
