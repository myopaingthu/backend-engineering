import { createServer } from "node:http";
import { once } from "node:events";

const bookings = [];

async function readJson(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) { // the request body is a stream
    size += chunk.length;
    if (size > 100_000) throw Object.assign(new Error("too large"), { status: 413 });
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8")); }
  catch { throw Object.assign(new Error("invalid JSON"), { status: 400 }); }
}
const send = (res, status, body) => {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
};

export const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://localhost");
    const match = url.pathname.match(/^\/bookings\/(\d+)$/);

    if (req.method === "POST" && url.pathname === "/bookings") {
      const booking = { id: bookings.length + 1, ...(await readJson(req)) };
      bookings.push(booking);
      return send(res, 201, booking);
    }
    if (req.method === "GET" && match) {
      const booking = bookings[Number(match[1]) - 1];
      return booking ? send(res, 200, booking) : send(res, 404, { error: "not found" });
    }
    send(res, 404, { error: "no such route" });
  } catch (error) {
    send(res, error.status ?? 500, { error: error.status ? error.message : "internal error" });
  }
});

// Try it
server.listen(0);
await once(server, "listening");
const base = `http://localhost:${server.address().port}`;
const call = async (method, path, body) => {
  const res = await fetch(base + path, { method, body });
  console.log(method, path, "->", res.status, await res.text());
};
await call("POST", "/bookings", '{"event":"Jazz"}');
await call("GET", "/bookings/1");
await call("GET", "/bookings/99");
await call("POST", "/bookings", "{broken");
server.close();
