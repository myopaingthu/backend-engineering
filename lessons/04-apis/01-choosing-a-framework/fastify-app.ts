import Fastify from "fastify";

const app = Fastify();
app.get<{ Params: { id: number } }>("/events/:id", {
  schema: {
    params: { type: "object", properties: { id: { type: "integer", minimum: 1 } } },
    response: { 200: { type: "object", properties: { id: { type: "integer" }, name: { type: "string" } } } },
  },
}, async (req) => ({ id: req.params.id, name: "Jazz", internalNote: "never sent" }));

// inject() tests a route without opening a port
console.log((await app.inject("/events/7")).json());
console.log((await app.inject("/events/abc")).json().message);
