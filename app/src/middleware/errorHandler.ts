import type { ErrorRequestHandler, RequestHandler } from "express";
import { z } from "zod";
import { AppError } from "../lib/errors.ts";
import { logger } from "../lib/logger.ts";

export const notFoundHandler: RequestHandler = (req) => {
  throw new AppError(404, "route_not_found", `No route for ${req.method} ${req.path}`);
};

/** The only place that turns errors into responses. Body follows RFC 9457 (problem+json). */
export const errorHandler: ErrorRequestHandler = (err, _req, res, next) => {
  if (res.headersSent) return next(err);
  const appError = toAppError(err);
  if (appError.status >= 500) logger.error({ err }, "request failed");
  res.status(appError.status).type("application/problem+json").json({
    type: `https://ticketrush.example/errors/${appError.code}`,
    title: appError.message,
    status: appError.status,
    code: appError.code,
    ...(appError.details ? { errors: appError.details } : {}),
  });
};

function toAppError(err: unknown): AppError {
  if (err instanceof AppError) return err;
  if (err instanceof z.ZodError) {
    const details = err.issues.map((i) => ({ path: i.path.join("."), message: i.message }));
    return new AppError(400, "validation_failed", "The request is not valid", details);
  }
  // Errors from express.json(): malformed JSON (400), body too large (413)
  if (err instanceof Error && "status" in err && typeof err.status === "number" && err.status < 500) {
    return new AppError(err.status, "bad_request", err.message);
  }
  return new AppError(500, "internal_error", "Something went wrong"); // never leak the real message
}
