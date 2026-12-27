import express, { type ErrorRequestHandler, type RequestHandler } from "express";
import supertest from "supertest";

const trail: string[] = [];
const station = (name: string): RequestHandler => (_req, res, next) => {
  trail.push(`in ${name}`);
  res.on("finish", () => trail.push(`finish ${name}`)); // after the response was sent
  next(); // without this line, the request hangs forever
};
const requireKey: RequestHandler = (req, res, next) => {
  if (req.get("x-key") !== "secret") { res.status(401).json({ error: "who are you?" }); return; }
  next();
};

const app = express();
app.use(station("logger")); // for every route below this line
app.get("/public", (_req, res) => { res.json("hello"); });
app.use(requireKey); // only for routes below this line
app.get("/private", station("extra"), (_req, res) => { trail.push("handler"); res.json("secret plans"); });
app.get("/broken", async () => { throw new Error("database password is hunter2"); });

// FOUR parameters make it an error handler. It must come last
const onError: ErrorRequestHandler = (error, _req, res, _next) => {
  trail.push(`logged: ${(error as Error).message}`);
  res.status(500).json({ error: "Something went wrong" }); // never send the real message
};
app.use(onError);

const api = supertest(app);
console.log("public ", (await api.get("/public")).status);
console.log("private", (await api.get("/private")).status, "without a key");
trail.length = 0;
console.log("private", (await api.get("/private").set("x-key", "secret")).status, "with a key", trail);
trail.length = 0;
console.log("broken ", (await api.get("/broken").set("x-key", "secret")).body, trail[1]);
