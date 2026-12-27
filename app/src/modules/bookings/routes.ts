import { Router } from "express";
import { z } from "zod";
import { requireUser } from "../../middleware/auth.ts";
import { IdParam } from "../events/routes.ts";
import * as bookings from "./service.ts";

const NewBooking = z.object({
  eventId: z.string().regex(/^\d{1,18}$/),
  quantity: z.number().int().min(1).max(6),
});
const IdempotencyKey = z.string({ error: "Idempotency-Key header is required" }).min(8).max(100);
const Pay = z.object({ card: z.string().startsWith("tok_") });

export const bookingRoutes = Router();
bookingRoutes.use(requireUser);

bookingRoutes.post("/", async (req, res) => {
  const idempotencyKey = IdempotencyKey.parse(req.get("idempotency-key"));
  const input = NewBooking.parse(req.body);
  const { booking, replayed } = await bookings.createBooking({ ...input, idempotencyKey, userId: req.user!.id });
  if (replayed) res.set("Idempotent-Replayed", "true");
  res.status(201).location(`/v1/bookings/${booking.id}`).json(booking);
});

bookingRoutes.get("/:id", async (req, res) => {
  res.json(await bookings.getBooking(req.user!.id, IdParam.parse(req.params).id));
});

bookingRoutes.post("/:id/pay", async (req, res) => {
  const { id } = IdParam.parse(req.params);
  res.json(await bookings.payBooking(req.user!.id, id, Pay.parse(req.body).card));
});
