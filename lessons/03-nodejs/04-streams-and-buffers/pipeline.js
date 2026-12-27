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
