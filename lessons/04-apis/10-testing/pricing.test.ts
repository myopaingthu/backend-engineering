import assert from "node:assert/strict";
import { describe, it, mock } from "node:test";

export function totalCents(priceCents: number, quantity: number): number {
  const discount = quantity >= 5 ? 0.9 : 1;
  return Math.round(priceCents * quantity * discount);
}
/** Dependencies come in as arguments, so a test can pass a fake. */
async function confirm(email: string, send: (to: string) => Promise<void>): Promise<string> {
  try { await send(email); return "sent"; } catch { return "will retry"; }
}

describe("totalCents", () => {
  for (const [price, quantity, expected] of [[1000, 1, 1000], [1000, 4, 4000], [1000, 5, 4500], [333, 5, 1499]] as const) {
    it(`charges ${expected} for ${quantity} x ${price}`, () => assert.equal(totalCents(price, quantity), expected));
  }
});
describe("confirm", () => {
  it("survives a broken mail server", async () => {
    const send = mock.fn(async () => { throw new Error("smtp down"); });
    assert.equal(await confirm("ada@x.dev", send), "will retry");
    assert.equal(send.mock.callCount(), 1);
  });
});
