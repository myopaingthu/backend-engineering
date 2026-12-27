---
title: "API security essentials"
summary: "The OWASP Top 10 for Node developers: injection, XSS, CSRF, CORS, SSRF and safe defaults."
minutes: 35
asked: often
---

# 4.9 API security essentials

You do not need to be a hacker. A small set of habits stops most attacks. The **OWASP Top 10** lists the most common risks for web applications. The 2025 edition:

| | Risk | Your habit |
| --- | --- | --- |
| A01 | Broken access control (now includes SSRF) | owner in every query, deny by default |
| A02 | Security misconfiguration | helmet, no stack traces, closed ports |
| A03 | Software supply chain failures | lockfile, `npm ci`, update bots |
| A04 | Cryptographic failures | TLS everywhere, Argon2id, no home-made crypto |
| A05 | Injection | parameters, never strings |
| A06 | Insecure design | think about abuse before writing code |
| A07 | Authentication failures | rate limits, MFA, rotation |
| A08 | Software or data integrity failures | signed webhooks, protected pipelines |
| A09 | Security logging and alerting failures | log logins and denials, alert on patterns |
| A10 | Mishandling of exceptional conditions | one error handler, fail closed |

## XSS: your page runs the attacker's script

Someone writes `<script>steal(document.cookie)</script>` in a comment. If your page prints it as HTML, it runs in the browser of each visitor.

- Output must be **escaped**. React, Vue and template engines do it by default. The danger is `dangerouslySetInnerHTML` and `innerHTML`. If you must allow HTML, clean it with DOMPurify.
- Add a **Content Security Policy** header: a list of allowed script sources. It limits the damage if something slips through.
- `HttpOnly` cookies cannot be read by scripts.

## CSRF: your browser is used against you

You are logged in at your bank. You visit an evil page that contains a hidden form posting to `bank.com/transfer`. The browser attaches your cookie automatically.

Defences: `SameSite=Lax` or `Strict` cookies, plus a CSRF token or a check of the `Origin` header for requests that change data. If you send a token in the `Authorization` header and not in a cookie, CSRF does not apply, because browsers never add that header by themselves.

## CORS: often misunderstood

Browsers stop a page on `a.com` from *reading* answers of `b.com`. **CORS** headers let `b.com` make exceptions. So CORS *loosens* a protection. It does not protect your API from curl, Postman or other servers.

```ts file=cors.ts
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
```
```text output="node cors.ts"
https://app.example.com -> https://app.example.com
https://evil.example -> no permission (the browser hides the answer)
[
  'content-security-policy',
  'strict-transport-security',
  'x-content-type-options'
]
```

## SSRF: your server calls the wrong address

A feature like "import an image from this URL" can be abused with `http://169.254.169.254/`, the address where cloud servers hand out credentials, or `http://localhost:6379`. The request comes from *inside* your network.

Defence: allow only known hosts if you can. Otherwise accept only `https`, resolve the name, refuse private addresses, **connect to the address you checked**, and do not follow redirects blindly.

```ts file=ssrf.ts
import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";

const blocked = new BlockList();
for (const [net, bits] of [["10.0.0.0", 8], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.168.0.0", 16], ["0.0.0.0", 8]] as const) {
  blocked.addSubnet(net, bits, "ipv4");
}
async function assertPublic(input: string): Promise<string> {
  const url = new URL(input);
  if (url.protocol !== "https:") throw new Error("only https");
  const { address, family } = isIP(url.hostname) ? { address: url.hostname, family: 4 } : await lookup(url.hostname);
  if (family !== 4 || blocked.check(address, "ipv4")) throw new Error("address not allowed");
  return address; // connect to exactly this address, or DNS may answer differently next time
}
for (const url of ["http://example.com/a.png", "https://169.254.169.254/latest", "https://localhost/", "https://93.184.215.14/a.png"]) {
  console.log(url, "->", await assertPublic(url).catch((e: Error) => `refused: ${e.message}`));
}
```
```text output="node ssrf.ts"
http://example.com/a.png -> refused: only https
https://169.254.169.254/latest -> refused: address not allowed
https://localhost/ -> refused: address not allowed
https://93.184.215.14/a.png -> 93.184.215.14
```

## Smaller habits that matter

- Limit the size of request bodies, of lists, and of uploaded files.
- Beware of regular expressions such as `(a+)+$` on user input. Some take exponential time (**ReDoS**).
- Compare secrets with `crypto.timingSafeEqual`, not `===`.
- Create random tokens with `crypto.randomBytes`, never `Math.random`.
- Keep secrets out of logs, and replace any that leaked.

## In TicketRush
helmet, a 100 KB body limit, Zod at every border, limits on login by IP *and* account, and [errors that never reveal internals](../../../app/src/middleware/errorHandler.ts).

## Interview questions

### XSS versus CSRF?
With XSS, the attacker's script runs inside my page and can do anything the user can. With CSRF, another site makes the user's browser send a request with the user's cookies. XSS is prevented by escaping and CSP, CSRF by SameSite cookies and tokens.

### What is CORS and what does it not do?
A browser rule that decides which other origins may read a response. It is not authentication, and it does not stop non-browser clients. Reflecting any origin together with credentials is a serious hole.

### What is a preflight request?
Before a cross-origin request that is not "simple", for example with JSON or an Authorization header, the browser sends an OPTIONS request and asks for permission.

### How do you secure a public API?
TLS, authentication, ownership checks, schema validation, rate limits, size limits, security headers, minimal error details, dependency updates, logging with alerts, and secrets in a secret manager.

### What is SSRF?
An attacker makes my server send requests to addresses it should not reach, such as cloud metadata or internal services. I use an allow-list or block private ranges after resolving DNS, and separate networks.

## Exercises

### Verify a webhook
A payment provider signs each webhook with HMAC-SHA256 over the raw body. Write the check.
<details>
<summary>Show the answer</summary>

```ts
function verify(rawBody: Buffer, signature: string, secret: string): boolean {
  const expected = createHmac("sha256", secret).update(rawBody).digest();
  const given = Buffer.from(signature, "hex");
  return given.length === expected.length && timingSafeEqual(given, expected);
}
```
Use the *raw* bytes, not the parsed and re-serialized JSON. Lesson 6.11 builds the full endpoint.

</details>

## One-liners
- **XSS**: "Their script in my page: escape output and set a CSP."
- **CSRF**: "Another site uses my cookies: SameSite plus a token."
- **CORS**: "CORS relaxes a browser rule; it does not protect my server."
- **SSRF**: "Never let users choose where my server connects."

## Read more
- [OWASP Top 10:2025](https://owasp.org/Top10/2025/)
- [OWASP cheat sheets](https://cheatsheetseries.owasp.org/)
