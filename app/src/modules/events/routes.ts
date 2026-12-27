import { Router } from "express";
import { z } from "zod";
import { requireRole } from "../../middleware/auth.ts";
import { insertEvent } from "./repository.ts";
import { getEvent, listEvents } from "./service.ts";

const ListQuery = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  cursor: z.string().max(200).optional(),
});
export const IdParam = z.object({ id: z.string().regex(/^\d{1,18}$/, "must be a number") });
const NewEvent = z.object({
  name: z.string().trim().min(1).max(200),
  venue: z.string().trim().min(1).max(200),
  startsAt: z.coerce.date().refine((d) => d > new Date(), "must be in the future"),
  priceCents: z.number().int().min(0),
  capacity: z.number().int().min(1).max(200_000),
});

export const eventRoutes = Router();

eventRoutes.get("/", async (req, res) => {
  const query = ListQuery.parse(req.query);
  res.json(await listEvents(query.limit, query.cursor));
});

eventRoutes.get("/:id", async (req, res) => {
  res.json(await getEvent(IdParam.parse(req.params).id));
});

eventRoutes.post("/", requireRole("organizer"), async (req, res) => {
  const event = await insertEvent(req.user!.id, NewEvent.parse(req.body));
  res.status(201).location(`/v1/events/${event.id}`).json(event);
});
