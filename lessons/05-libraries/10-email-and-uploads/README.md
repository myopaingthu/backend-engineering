---
title: "Email and file uploads"
summary: "Two features every product needs, and the traps in both."
minutes: 20
asked: sometimes
---

# 5.10 Email and file uploads

## Email

Sending is easy. Arriving is hard.

```ts file=email.ts
import { createTransport } from "nodemailer";

// jsonTransport sends nothing. Perfect for tests and this lesson
const mailer = createTransport({ jsonTransport: true });
const info = await mailer.sendMail({
  from: "TicketRush <tickets@ticketrush.example>",
  to: "ada@x.dev",
  subject: "Your tickets",
  text: "Booking 42 is confirmed.", // always include a plain text version
  html: "<p>Booking <b>42</b> is confirmed.</p>",
});
const message = JSON.parse(info.message as string);
console.log(message.subject, "->", message.to[0].address);
```
```text output="node email.ts"
Your tickets -> ada@x.dev
```

In production:

1. **Always through a queue** (lesson 5.5). Mail servers are slow and sometimes down.
2. **Use a provider**: Amazon SES, Resend, Postmark, SendGrid. Mail from your own server usually ends in spam.
3. **Prove that you are the sender** with three DNS records: **SPF** (who may send), **DKIM** (a signature), **DMARC** (what to do with fakes).
4. **Listen for bounces.** If you keep writing to dead addresses, providers will block you.
5. In development, catch everything with a local tool such as **Mailpit**, so that no test email reaches a real customer.

## File uploads

A file cannot travel well in JSON. Browsers send `multipart/form-data`: several parts in one body. There are two strategies.

### Small files through your server

**busboy** reads the parts as streams, and **multer** is a comfortable Express wrapper around it.

```ts file=upload.ts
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
```
```text output="node upload.ts"
png:        201 { name: 'a1f76d954944.png', bytes: 108 }
fake png:   415 { error: 'only PNG' }
too large:  413 { error: 'too large' }
```

### Large files directly to storage

Why should 2 GB of video pass through your Node server? With a **presigned URL**, the browser uploads directly to S3, Cloudflare R2 or similar:

```text
1. browser -> API       "I want to upload cat.mp4, 2 GB, video/mp4"
2. API                   checks the user, quota, type; signs a URL, valid for 5 minutes
3. browser -> storage    PUT the bytes to that URL
4. storage -> API        event "object created" (or the browser reports it)
5. API                   checks size and type, queues a job for scanning and thumbnails
```

Your server never touches the bytes, and stays small.

## Rules for uploads

- Limit size and number.
- Decide by content, not by name or claimed type.
- Generate the stored name yourself. `../../etc/passwd` is a real attack (path traversal).
- Never store uploads where the web server might execute them. Serve them from a separate domain with `Content-Disposition: attachment`.
- Scan for malware if other users will download them.
- SVG files can contain scripts. Treat them as HTML.

## Interview questions

### How would you handle large file uploads?
Presigned URLs, so that the client uploads directly to object storage, in parts for very large files. The API only checks permissions and records metadata. After the upload, a job checks the file and creates versions of it.

### Why not store files in the database or on the server's disk?
In the database they make backups and caches heavy. On a server's disk they disappear with the container and are not visible to other instances. Object storage is cheap, durable and works with a CDN.

### Which checks do you apply to an uploaded image?
Size limit, real type from its first bytes, my own file name, and re-encoding with a library such as `sharp`, which removes hidden content and metadata like GPS positions.

### Why do emails belong in a queue?
The provider can be slow or down. The user should not wait or see an error for that. The queue retries, and an idempotency key prevents double sending.

## Exercises

### Profile pictures
Design it: upload, three sizes, display.
<details>
<summary>Show the answer</summary>

Presigned upload to a private area. An "object created" event starts a job. The job checks the file with `sharp`, creates three WebP sizes under a new name with a content hash, stores them in the public area, updates the user, and deletes the original. Images are served by a CDN and cached for a year, because the hash changes when the picture does.

</details>

## One-liners
- **Email**: "Queue it, use a provider, set SPF, DKIM and DMARC."
- **Uploads**: "Large files go directly to object storage with a presigned URL."
- **Trust**: "Check the bytes, never the file name."

## Read more
- [OWASP: File upload cheat sheet](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html)
