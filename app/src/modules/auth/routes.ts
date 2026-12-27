import { Router } from "express";
import { z } from "zod";
import { loginRateLimit } from "../../middleware/rateLimit.ts";
import * as auth from "./service.ts";

const Credentials = z.object({ email: z.email().max(254), password: z.string().min(8).max(128) });
const Register = Credentials.extend({ role: z.enum(["customer", "organizer"]).default("customer") });
const Refresh = z.object({ refreshToken: z.string().min(1) });

export const authRoutes = Router();

authRoutes.post("/register", loginRateLimit, async (req, res) => {
  const input = Register.parse(req.body);
  res.status(201).json(await auth.register(input.email, input.password, input.role));
});

authRoutes.post("/login", loginRateLimit, async (req, res) => {
  const input = Credentials.parse(req.body);
  res.json(await auth.login(input.email, input.password));
});

authRoutes.post("/refresh", async (req, res) => {
  res.json(await auth.refresh(Refresh.parse(req.body).refreshToken));
});

authRoutes.post("/logout", async (req, res) => {
  await auth.logout(Refresh.parse(req.body).refreshToken);
  res.status(204).end();
});
