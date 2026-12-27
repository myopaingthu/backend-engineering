// The business code owns this small interface (D, I)
type PaymentProvider = { charge(cents: number, key: string): Promise<{ ok: boolean }> };

// Each provider adapts itself to it. A new one is a new entry, not a new "if" (O)
const providers: Record<string, PaymentProvider> = {
  card: { charge: async (cents) => ({ ok: cents < 100_000 }) },
  wallet: { charge: async () => ({ ok: true }) },
};

// Knows rules, not providers (S). Everything it needs comes in as an argument
const createCheckout = (deps: { provider: PaymentProvider; now: () => Date }) => ({
  async pay(booking: { id: string; cents: number; expiresAt: Date }) {
    if (booking.expiresAt <= deps.now()) return "expired";
    const { ok } = await deps.provider.charge(booking.cents, `booking-${booking.id}`);
    return ok ? "confirmed" : "declined";
  },
});

const now = () => new Date("2027-01-01T12:00:00Z");
const booking = { id: "7", cents: 5000, expiresAt: new Date("2027-01-01T12:05:00Z") };
console.log(await createCheckout({ provider: providers["card"]!, now }).pay(booking));
console.log(await createCheckout({ provider: providers["wallet"]!, now }).pay({ ...booking, expiresAt: new Date(0) }));
