import { z } from "zod";

// Read process.env once, at startup, and crash with a clear message if it is wrong.
// The rest of the app imports `config` and never touches process.env.
const Env = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().default(3000),
  DATABASE_URL: z.string().default("postgres://app:app@localhost:5432/ticketrush"),
  DB_POOL_MAX: z.coerce.number().int().positive().default(10),
  REDIS_URL: z.string().default("redis://localhost:6379"),
  JWT_SECRET: z.string().min(32).default("dev-only-secret-change-me-32-characters"),
  HOLD_SECONDS: z.coerce.number().positive().default(300),
  LOG_LEVEL: z.string().default("info"),
  SMTP_URL: z.string().optional(),
  // How many proxies sit in front of the app. 0 = none. Never "trust everyone".
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).default(0),
  RATE_LIMIT_PER_MINUTE: z.coerce.number().int().positive().default(300),
});

const parsed = Env.safeParse(process.env);
if (!parsed.success) {
  console.error(`Invalid environment:\n${z.prettifyError(parsed.error)}`);
  process.exit(1);
}
if (parsed.data.NODE_ENV === "production" && parsed.data.JWT_SECRET.startsWith("dev-only")) {
  console.error("Refusing to start: set a real JWT_SECRET in production.");
  process.exit(1);
}

export const config = Object.freeze(parsed.data);
