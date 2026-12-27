import { createInterface } from "node:readline";
import { Readable } from "node:stream";

// In real life: createReadStream("sales.csv") or an upload
const csv = Readable.from(["city,cents\nBang", "kok,5000\nYangon,3000\n", "Bangkok,2500\n"]);

const totals = new Map();
let header = true;
for await (const line of createInterface({ input: csv })) { // glues broken lines together
  if (header) { header = false; continue; }
  const [city, cents] = line.split(",");
  totals.set(city, (totals.get(city) ?? 0) + Number(cents));
}
console.log(totals);
