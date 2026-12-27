import type { RequestHandler } from "express";
import { requestContext } from "../lib/context.ts";
import { forbidden, unauthorized } from "../lib/errors.ts";
import { verifyAccessToken, type AuthUser, type Role } from "../modules/auth/tokens.ts";

declare global {
  namespace Express {
    interface Request { user?: AuthUser }
  }
}

/** Reads the token if there is one. A bad token is an error; no token just means anonymous. */
export const authenticate: RequestHandler = async (req, _res, next) => {
  const header = req.get("authorization");
  if (header?.startsWith("Bearer ")) {
    req.user = await verifyAccessToken(header.slice(7));
    const store = requestContext.getStore();
    if (store) store.userId = req.user.id;
  }
  next();
};

export const requireUser: RequestHandler = (req, _res, next) => {
  if (!req.user) throw unauthorized();
  next();
};

export const requireRole = (role: Role): RequestHandler => (req, _res, next) => {
  if (!req.user) throw unauthorized();
  if (req.user.role !== role) throw forbidden();
  next();
};
