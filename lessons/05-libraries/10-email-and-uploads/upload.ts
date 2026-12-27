import busboy from "busboy";
import express from "express";
import { createHash } from "node:crypto";
import supertest from "supertest";

const app = express();
app.post("/avatar", (req, res) => {
  const parser = busboy({ headers: req.headers, limits: { files: 1, fileSize: 1_000 } }); // limits first!
  parser.on("file", async (_field, file) => {
    const chunks: Buffer[] = [];
    for await (const chunk of file) chunks.push(chunk as Buffer); // small file: memory is fine
    if (file.truncated) { res.status(413).json({ error: "too large" }); return; }
    const data = Buffer.concat(chunks);
    // Never trust the file name or the claimed type. Look at the first bytes
    const isPng = data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    if (!isPng) { res.status(415).json({ error: "only PNG" }); return; }
    const name = `${createHash("sha256").update(data).digest("hex").slice(0, 12)}.png`; // our own name
    res.status(201).json({ name, bytes: data.length });
  });
  req.pipe(parser);
});

const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(100)]);
const send = async (label: string, data: Buffer) => {
  const res = await supertest(app).post("/avatar").attach("file", data, "../../etc/passwd.png");
  console.log(label, res.status, res.body);
};
await send("png:       ", png);
await send("fake png:  ", Buffer.from("<script>alert(1)</script>"));
await send("too large: ", Buffer.concat([png, Buffer.alloc(5_000)]));
