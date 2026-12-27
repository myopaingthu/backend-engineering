import { createHmac, timingSafeEqual } from "node:crypto";
import express from "express";
import supertest from "supertest";

const SECRET = "whsec_demo";
const seen = new Set<string>(); // in production: a table with a unique key
const queue: string[] = [];

const app = express();
// The RAW bytes are needed: parsing and re-serializing would change them
app.post("/webhooks/payments", express.raw({ type: "application/json" }), (req, res) => {
  // 1. Is it really from them? And is it fresh? (protects against replay)
  const timestamp = req.get("x-timestamp") ?? "0";
  const expected = createHmac("sha256", SECRET).update(`${timestamp}.`).update(req.body as Buffer).digest();
  const given = Buffer.from(req.get("x-signature") ?? "", "hex");
  const fresh = Math.abs(Date.now() / 1000 - Number(timestamp)) < 300;
  if (given.length !== expected.length || !timingSafeEqual(given, expected) || !fresh) { res.status(401).end(); return; }

  // 2. Did we already get it? Providers deliver at least once
  const event = JSON.parse(String(req.body)) as { id: string; type: string };
  if (seen.has(event.id)) { res.status(200).send("duplicate"); return; }
  seen.add(event.id);

  // 3. Answer fast, work later. Slow answers look like failures and are sent again
  queue.push(event.type);
  res.status(200).send("accepted");
});

const send = async (label: string, body: string, secret = SECRET) => {
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature = createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");
  const res = await supertest(app).post("/webhooks/payments")
    .set({ "content-type": "application/json", "x-timestamp": timestamp, "x-signature": signature }).send(body);
  console.log(label, res.status, res.text);
};
const body = '{"id":"evt_1","type":"payment.succeeded"}';
await send("genuine:  ", body);
await send("again:    ", body);
await send("forged:   ", body, "wrong-secret");
console.log("work to do:", queue);
