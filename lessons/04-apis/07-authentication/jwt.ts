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
