---
title: "Authentication: passwords, sessions and JWT"
summary: "Store passwords safely, choose between sessions and tokens, and rotate refresh tokens."
minutes: 40
asked: often
---

# 4.7 Authentication: passwords, sessions and JWT

**Authentication** answers "who are you?". **Authorization** (next lesson) answers "what may you do?".

## Passwords: slow on purpose

Never store a password, and never store a fast hash of it. A graphics card tries billions of SHA-256 hashes per second. Password hashing functions are built to be slow and to need memory: **Argon2id** is the first recommendation today, and scrypt and bcrypt are acceptable.

```ts file=passwords.ts
import { hash, verify } from "@node-rs/argon2";
import { createHash } from "node:crypto";

const a = await hash("correct horse");
const b = await hash("correct horse");
console.log("same password, different hashes:", a !== b); // a random salt is included
console.log(a.split("$").slice(1, 4)); // algorithm and cost are stored with it
console.log(await verify(a, "correct horse"), await verify(a, "wrong"));

const start = performance.now();
for (let i = 0; i < 1000; i++) createHash("sha256").update("x").digest();
const sha256 = (performance.now() - start) / 1000; // average of 1,000 runs
const before = performance.now();
await hash("x");
const argon2 = performance.now() - before;
console.log("argon2 is at least 100x slower than sha256:", argon2 / sha256 > 100);
```
```text output="node passwords.ts"
same password, different hashes: true
[ 'argon2id', 'v=19', 'm=19456,t=2,p=1' ]
true false
argon2 is at least 100x slower than sha256: true
```

The **salt** is random data mixed into each hash. Two users with the same password get different hashes, and precomputed tables become useless.

## Sessions or tokens?

HTTP forgets you after each request, so every request must carry proof.

**Session**: like a cloakroom ticket. The server keeps your data (usually in Redis) and gives you a random number in a cookie. Each request looks it up.

**JWT**: like a passport. The token itself contains your id and role, and a signature that proves nobody changed it. The server only checks the signature and looks up nothing.

| | Session | JWT |
| --- | --- | --- |
| Log out / block a user now | easy: delete the session | hard: valid until it expires |
| Lookup per request | yes (Redis, under 1 ms) | no |
| Several services | all need the session store | each verifies alone |
| Good for | one web application | APIs, mobile apps, many services |

For a normal website with its own backend, sessions are the simpler and safer choice.

## What is inside a JWT

```ts file=jwt.ts
import { SignJWT, jwtVerify, decodeJwt } from "jose";

const secret = new TextEncoder().encode("a-secret-with-at-least-32-characters!");
const token = await new SignJWT({ role: "customer" })
  .setProtectedHeader({ alg: "HS256" }).setSubject("42")
  .setIssuer("ticketrush").setAudience("ticketrush-api")
  .setIssuedAt().setExpirationTime("15m").sign(secret);

console.log("parts:", token.split(".").length, "(header.payload.signature)");
const { sub, role } = decodeJwt(token); // no secret needed: anyone can READ it
console.log("anyone can read this:", { sub, role });

const check = (t: string) => jwtVerify(t, secret, { algorithms: ["HS256"], issuer: "ticketrush", audience: "ticketrush-api" })
  .then(() => "valid", (e: Error) => `rejected: ${e.message}`);
console.log(await check(token));

// Change the role, keep the old signature
const [header, , signature] = token.split(".");
const forged = Buffer.from(JSON.stringify({ ...decodeJwt(token), role: "organizer" })).toString("base64url");
console.log(await check(`${header}.${forged}.${signature}`));
```
```text output="node jwt.ts"
parts: 3 (header.payload.signature)
anyone can read this: { sub: '42', role: 'customer' }
valid
rejected: signature verification failed
```

A JWT is **signed, not encrypted**. Put nothing secret in it. Always fix the allowed `algorithms`, and check issuer, audience and expiry.

## Access and refresh tokens

How can tokens be short-lived without asking for the password every 15 minutes? Use two:

- **Access token**: JWT, 5 to 15 minutes. Sent with every request.
- **Refresh token**: random text, valid for weeks, stored (as a hash) in the database. Sent only to `/refresh` to get a new pair.

With **rotation**, each refresh token works once. If an old one is used again, two parties have it: somebody copied it. You cannot know who the thief is, so you cancel the entire *family*, and both must log in again.

```text
login        -> R1
refresh R1   -> R2      (R1 is now used)
thief uses R1 -> ALARM: cancel R1, R2 and everything after them
```

## Where to keep tokens in a browser

`localStorage` can be read by any script on the page, so one XSS hole gives your tokens away. Use a cookie: `HttpOnly` (scripts cannot read it), `Secure` (HTTPS only), `SameSite=Lax` (not sent with cross-site POST requests).

## Log in with Google: OAuth 2.0 and OpenID Connect

**OAuth 2.0** lets an app act for you without your password. **OpenID Connect** (OIDC) adds identity on top: an ID token that says who you are. The flow for web apps is **Authorization Code with PKCE**:

1. Your app sends the user to Google with a hashed random secret (PKCE) and a random `state`.
2. The user logs in there and agrees.
3. Google sends the browser back with a short-lived `code`.
4. Your *server* exchanges the code, together with the original secret, for tokens.

Do not build this alone. Use a library or a service: Better Auth, Auth.js, Passport, Keycloak, Auth0, Clerk. And offer **passkeys** if you can: they cannot be phished.

## In TicketRush
[Tokens](../../../app/src/modules/auth/tokens.ts), [login, rotation and reuse detection](../../../app/src/modules/auth/service.ts), and a [test that steals a refresh token](../../../app/test/api.test.ts).

## Interview questions

### Session or JWT?
Sessions can be cancelled immediately and are simple, and cost a lookup. JWTs need no lookup and work well across services, but stay valid until they expire. For a classic web app I choose sessions in Redis. For APIs with several services, short access tokens plus rotating refresh tokens.

### How do you log out a user with JWTs?
Revoke the refresh token, so that no new access tokens are issued. The current one lives for some minutes at most. If that is too long, I keep a small deny-list of token ids in Redis until they expire.

### How do you store passwords?
With Argon2id (or bcrypt/scrypt), a random salt per password, and a cost tuned to roughly 50 to 250 ms. The parameters are stored in the hash, so I can raise them later and re-hash at the next login.

### Where should a browser store tokens?
In an HttpOnly, Secure, SameSite cookie. In localStorage, any injected script could steal them. With cookies, I also have to think about CSRF.

### What is PKCE?
Protection for the OAuth code flow. The client creates a random verifier and first sends only its hash. Whoever exchanges the code must show the verifier, so a stolen code is useless.

### How does the login endpoint avoid telling attackers which emails exist?
The same message for "unknown email" and "wrong password", and the same time: I verify against a dummy hash when the user does not exist.

## Exercises

### Password reset
Design a safe "forgot password".
<details>
<summary>Show the answer</summary>

Always answer "if this address exists, we sent an email". Create a random token of 32 bytes, store only its hash with an expiry of 30 minutes and single use. After the change, revoke all sessions and refresh tokens and inform the user. Rate limit per IP and per address.

</details>

## One-liners
- **Passwords**: "Slow, salted, Argon2id."
- **Session vs JWT**: "A session is a cloakroom ticket, a JWT is a passport."
- **JWT**: "Signed, not encrypted: anyone can read it."
- **Rotation**: "Each refresh token works once; reuse means theft, so the family is revoked."

## Read more
- [OWASP: Password storage cheat sheet](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)
- [RFC 9700: OAuth 2.0 security best current practice](https://www.rfc-editor.org/rfc/rfc9700)
