import { createHash, randomBytes } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import { config } from "../../config.ts";
import { unauthorized } from "../../lib/errors.ts";

export type Role = "customer" | "organizer";
export type AuthUser = { id: string; role: Role };

const secret = new TextEncoder().encode(config.JWT_SECRET);
const options = { issuer: "ticketrush", audience: "ticketrush-api" };

export function signAccessToken(user: AuthUser): Promise<string> {
  return new SignJWT({ role: user.role })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.id)
    .setIssuer(options.issuer)
    .setAudience(options.audience)
    .setIssuedAt()
    .setExpirationTime("15m")
    .sign(secret);
}

export async function verifyAccessToken(token: string): Promise<AuthUser> {
  try {
    // Pinning the algorithm stops a forged token from choosing a weaker one.
    const { payload } = await jwtVerify(token, secret, { ...options, algorithms: ["HS256"] });
    return { id: payload.sub!, role: payload["role"] as Role };
  } catch {
    throw unauthorized("Invalid or expired access token");
  }
}

/** Refresh tokens are random strings. We store only a hash, like a password. */
export const newRefreshToken = () => randomBytes(32).toString("base64url");
export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
