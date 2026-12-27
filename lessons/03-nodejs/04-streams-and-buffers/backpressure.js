import { Writable } from "node:stream";
import { once } from "node:events";

const slow = () => new Writable({
  highWaterMark: 1000, // buffer limit in bytes
  write(_chunk, _encoding, done) { setImmediate(done); },
});
const chunk = Buffer.alloc(100);

const careless = slow();
for (let i = 0; i < 1000; i++) careless.write(chunk); // ignores the answer
console.log("careless: waiting in memory:", careless.writableLength);

const polite = slow();
let peak = 0;
for (let i = 0; i < 1000; i++) {
  if (!polite.write(chunk)) await once(polite, "drain");
  peak = Math.max(peak, polite.writableLength);
}
console.log("polite: at most", peak);
