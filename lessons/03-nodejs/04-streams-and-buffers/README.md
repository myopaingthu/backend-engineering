---
title: "Buffers, streams and backpressure"
summary: "Handle a 10 GB file with 50 MB of memory by working on small pieces."
minutes: 30
asked: often
---

# 3.4 Buffers, streams and backpressure

Two ways to move the water of a lake: carry the lake in one trip, or use a pipe. `readFile` is the first way: it loads the whole file into memory. A **stream** is the pipe: data flows in small **chunks**.

## Buffers: raw bytes

Files and networks carry bytes, not text. A `Buffer` is an array of bytes.

```js file=buffer.js
const b = Buffer.from("Hé");
console.log(b, b.length, "bytes for", "Hé".length, "characters"); // é needs two bytes in UTF-8
console.log(b.toString("hex"), b.toString("base64"), b.toString("utf8"));

// A chunk can end in the middle of a character. Never convert chunks one by one:
console.log(b.subarray(0, 2).toString() + b.subarray(2).toString(), "<- broken");
console.log(Buffer.concat([b.subarray(0, 2), b.subarray(2)]).toString(), "<- join first");
```
```text output="node buffer.js"
<Buffer 48 c3 a9> 3 bytes for 2 characters
48c3a9 SMOp Hé
H�� <- broken
Hé <- join first
```

## The four kinds of streams

| Kind | Example |
| --- | --- |
| **Readable**: data comes out | file being read, HTTP request on the server |
| **Writable**: data goes in | file being written, HTTP response |
| **Duplex**: both | TCP socket |
| **Transform**: in, changed, out | gzip, encryption, CSV parser |

## pipeline: connect them safely

```js file=pipeline.js
import { createReadStream, createWriteStream } from "node:fs";
import { rm, stat, writeFile } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import { Transform } from "node:stream";
import { createGzip } from "node:zlib";

await writeFile("/tmp/big.txt", "ticket sold\n".repeat(500_000)); // 6 MB

let bytes = 0;
const counter = new Transform({
  transform(chunk, _encoding, done) { bytes += chunk.length; done(null, chunk); },
});
await pipeline(createReadStream("/tmp/big.txt"), counter, createGzip(), createWriteStream("/tmp/big.gz"));

console.log("read", bytes, "bytes, wrote less than 1%:", (await stat("/tmp/big.gz")).size < bytes / 100);
await rm("/tmp/big.txt"); await rm("/tmp/big.gz");
```
```text output="node pipeline.js"
read 6000000 bytes, wrote less than 1%: true
```

Always use `pipeline`, not the older `.pipe()`. If one part fails, `pipeline` closes all of them and reports the error. `.pipe()` leaves files open, which is a leak.

## Backpressure

What if the source is faster than the destination? Reading a disk is fast, sending to a phone is slow. Without control, the chunks pile up in memory until the process dies. **Backpressure** is the signal "stop, I am full":

- `writable.write(chunk)` returns `false` when its internal buffer is full.
- You should then wait for the `drain` event before writing more.

```js file=backpressure.js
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
```
```text output="node backpressure.js"
careless: waiting in memory: 100000
polite: at most 900
```

`pipeline` and `for await` do this for you. You only need it by hand when you call `write` in a loop.

## Reading line by line

A readable stream is an async iterable, so you can use what you learned in lesson 1.9:

```js file=csv-report.js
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
```
```text output="node csv-report.js"
Map(2) { 'Bangkok' => 7500, 'Yangon' => 3000 }
```

For real CSV files, with quotes and commas inside fields, use a parser such as `csv-parse`.

## Common mistakes

| Mistake | Fix |
| --- | --- |
| `readFile` on user uploads or exports | stream them |
| `.pipe()` without error handling | `pipeline` |
| `text += chunk` | breaks characters that need several bytes. Use `setEncoding("utf8")` or join buffers |
| Collecting all chunks and then processing | you have built `readFile` again |

## Interview questions

### Why use streams?
Constant memory, whatever the size of the data, and a fast first byte, because the client receives data while the rest is still being produced. Typical uses are uploads, exports, compression and proxying.

### What is backpressure?
The mechanism by which a slow consumer slows down a fast producer. `write()` returns false when the buffer is full, and the producer waits for `drain`. `pipeline` handles it automatically.

### pipe versus pipeline?
Both forward data and respect backpressure. `pipeline` also forwards errors, destroys every stream if one fails, and gives me a promise. I always use `pipeline`.

### How would you export a million database rows as CSV?
Read with a cursor or a query stream, transform each row into a line, and pipe to the response through gzip. Memory stays flat. If it takes minutes, I make it a background job that writes to object storage and sends a link.

### What is highWaterMark?
The size of the internal buffer, after which a stream asks the producer to stop. It is a threshold, not a hard limit.

## Exercises

### Uppercase transform
Write a Transform that turns text into uppercase, and pipe `process.stdin` through it to `process.stdout`.
<details>
<summary>Show the answer</summary>

```js
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
const upper = new Transform({
  decodeStrings: false,
  transform(chunk, _enc, done) { done(null, String(chunk).toUpperCase()); },
});
process.stdin.setEncoding("utf8"); // keeps characters whole
await pipeline(process.stdin, upper, process.stdout);
```

</details>

## One-liners
- **Streams**: "Streams process data piece by piece, so memory does not grow with file size."
- **Backpressure**: "A slow writer tells a fast reader to wait."
- **pipeline**: "pipeline handles errors and cleanup; pipe does not."

## Read more
- [Node.js: Backpressuring in streams](https://nodejs.org/en/learn/modules/backpressuring-in-streams)
