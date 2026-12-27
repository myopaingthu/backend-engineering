import { z } from "zod";

const Query = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  sort: z.enum(["date", "price"]).default("date"),
});
console.log(Query.parse({ limit: "50" }));
console.log(Query.parse({}));
console.log(Query.safeParse({ limit: "9999" }).success); // always limit the limit

// A trap: Boolean("false") is true. Use stringbool for flags
console.log(z.coerce.boolean().parse("false"), z.stringbool().parse("false"));
