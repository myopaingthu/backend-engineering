import { randomUUID } from "node:crypto";
import { hash, verify } from "@node-rs/argon2";
import { pool, withTransaction, type Db } from "../../db/pool.ts";
import { conflict, unauthorized } from "../../lib/errors.ts";
import { logger } from "../../lib/logger.ts";
import { hashToken, newRefreshToken, signAccessToken, type AuthUser, type Role } from "./tokens.ts";

const REFRESH_DAYS = 30;
// Verified when the email does not exist, so both cases take the same time.
const dummyHash = await hash("a password nobody has");

export async function register(email: string, password: string, role: Role) {
  const result = await pool.query<{ id: string }>(
    `INSERT INTO users (email, password_hash, role) VALUES ($1, $2, $3)
     ON CONFLICT (email) DO NOTHING RETURNING id`,
    [email.toLowerCase(), await hash(password), role],
  );
  const row = result.rows[0];
  if (!row) throw conflict("email_taken", "This email is already registered");
  return { id: row.id, email: email.toLowerCase(), role };
}

export async function login(email: string, password: string) {
  const { rows } = await pool.query<{ id: string; role: Role; password_hash: string }>(
    "SELECT id, role, password_hash FROM users WHERE email = $1", [email.toLowerCase()]);
  const user = rows[0];
  const ok = await verify(user?.password_hash ?? dummyHash, password);
  if (!user || !ok) throw unauthorized("Wrong email or password"); // do not say which one
  return issueTokens(pool, user, randomUUID());
}

/**
 * Each refresh token works once. If one is presented a second time, somebody copied it:
 * we cannot tell the thief from the owner, so the whole family is revoked and both must log in.
 */
export async function refresh(token: string) {
  const outcome = await withTransaction(async (tx) => {
    const { rows } = await tx.query(
      `SELECT t.id, t.family_id, t.used_at, t.revoked_at, t.expires_at < now() AS expired,
              u.id AS user_id, u.role
       FROM refresh_tokens t JOIN users u ON u.id = t.user_id
       WHERE t.token_hash = $1 FOR UPDATE OF t`, [hashToken(token)]);
    const row = rows[0];
    if (!row || row.revoked_at || row.expired) return null;
    if (row.used_at) {
      await tx.query("UPDATE refresh_tokens SET revoked_at = now() WHERE family_id = $1", [row.family_id]);
      logger.warn({ userId: row.user_id, familyId: row.family_id }, "refresh token reuse detected");
      return null; // return, do not throw: throwing would roll back the revocation
    }
    await tx.query("UPDATE refresh_tokens SET used_at = now() WHERE id = $1", [row.id]);
    return issueTokens(tx, { id: row.user_id, role: row.role }, row.family_id);
  });
  if (!outcome) throw unauthorized("Invalid refresh token");
  return outcome;
}

export async function logout(token: string): Promise<void> {
  await pool.query(
    `UPDATE refresh_tokens SET revoked_at = now()
     WHERE family_id = (SELECT family_id FROM refresh_tokens WHERE token_hash = $1)`, [hashToken(token)]);
}

async function issueTokens(db: Db, user: AuthUser, familyId: string) {
  const refreshToken = newRefreshToken();
  await db.query(
    `INSERT INTO refresh_tokens (user_id, family_id, token_hash, expires_at)
     VALUES ($1, $2, $3, now() + $4 * interval '1 day')`,
    [user.id, familyId, hashToken(refreshToken), REFRESH_DAYS]);
  return { accessToken: await signAccessToken(user), refreshToken, expiresIn: 900 };
}
