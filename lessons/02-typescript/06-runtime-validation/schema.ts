import { z } from "zod";

const NewBooking = z.object({
  eventId: z.string().regex(/^\d+$/),
  quantity: z.number().int().min(1).max(6),
  note: z.string().trim().max(200).optional(),
});
type NewBooking = z.infer<typeof NewBooking>; // { eventId: string; quantity: number; note?: string }

const good = NewBooking.parse({ eventId: "42", quantity: 2, note: "  window  ", isAdmin: true });
console.log(good); // note trimmed, and the unknown field isAdmin removed

const bad = NewBooking.safeParse({ eventId: "abc", quantity: 99 });
if (!bad.success) for (const i of bad.error.issues) console.log(`${i.path.join(".")}: ${i.message}`);
