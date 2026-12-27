// Inference: TypeScript often knows already. Do not write what it can see
const city = "Bangkok"; // type: "Bangkok"
let count = 0; // type: number

// Write types at the borders: function parameters and exported results
type Venue = {
  readonly id: string; // cannot be reassigned through this type
  name: string;
  seats?: number; // may be missing: number | undefined
  tags: string[];
};

function describe(venue: Venue): string {
  // The checker forces you to think about the missing case
  return `${venue.name} (${venue.seats ?? "unknown"} seats, ${venue.tags.join(", ")})`;
}
console.log(describe({ id: "v1", name: "Hall 1", tags: ["indoor"] }));
