import express from "express";
import { once } from "node:events";
import type { AddressInfo } from "node:net";

const app = express();
app.use(express.json());
app.get("/events/:id", (req, res) => {
  res.json({ id: Number(req.params.id), name: "Jazz" });
});

const server = app.listen(0);
await once(server, "listening");
const res = await fetch(`http://localhost:${(server.address() as AddressInfo).port}/events/7`);
console.log(res.status, await res.json());
server.close();
