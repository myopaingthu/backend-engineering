import express from "express";
import helmet from "helmet";
import supertest from "supertest";

const allowed = new Set(["https://app.example.com"]);
const app = express();
app.use(helmet()); // a set of protective headers
app.use((req, res, next) => {
  const origin = req.get("origin");
  res.vary("Origin"); // caches must not mix answers for different origins
  if (origin && allowed.has(origin)) { // a list. Never echo back whatever arrives
    res.set({ "access-control-allow-origin": origin, "access-control-allow-credentials": "true" });
    if (req.method === "OPTIONS") { // the preflight: the browser asks first
      res.set({ "access-control-allow-methods": "GET,POST", "access-control-allow-headers": "content-type,authorization" });
      res.status(204).end();
      return;
    }
  }
  next();
});
app.get("/me", (_req, res) => { res.json({ name: "Ada" }); });

const ask = async (origin: string) => {
  const res = await supertest(app).get("/me").set("origin", origin);
  console.log(origin, "->", res.headers["access-control-allow-origin"] ?? "no permission (the browser hides the answer)");
};
await ask("https://app.example.com");
await ask("https://evil.example");
const headers = (await supertest(app).get("/me")).headers;
console.log(["content-security-policy", "strict-transport-security", "x-content-type-options"].filter((h) => h in headers));
