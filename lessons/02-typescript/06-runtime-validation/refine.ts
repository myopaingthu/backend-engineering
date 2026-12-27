import { z } from "zod";

const Period = z.object({ from: z.coerce.date(), to: z.coerce.date() })
  .refine((p) => p.from < p.to, { path: ["to"], error: "must be after from" });
console.log(Period.safeParse({ from: "2027-02-01", to: "2027-01-01" }).error?.issues[0]);

// A discriminated union gives precise errors, because it knows which shape was meant
const Payment = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("card"), token: z.string().startsWith("tok_") }),
  z.object({ kind: z.literal("voucher"), code: z.string().length(8) }),
]);
console.log(Payment.safeParse({ kind: "voucher", code: "X" }).error?.issues[0]?.path);
