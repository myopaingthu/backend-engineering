// Expected failures: the client did something we can explain. Everything else is a bug (500).
export class AppError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;
  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "AppError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const notFound = (what: string) => new AppError(404, "not_found", `${what} not found`);
export const unauthorized = (msg = "Authentication required") => new AppError(401, "unauthorized", msg);
export const forbidden = () => new AppError(403, "forbidden", "You may not do this");
export const conflict = (code: string, msg: string) => new AppError(409, code, msg);
