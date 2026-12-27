declare const brand: unique symbol;
type Brand<T, Name> = T & { readonly [brand]: Name };

type UserId = Brand<string, "UserId">;
type BookingId = Brand<string, "BookingId">;

// The only door in: check, then label
const toUserId = (s: string): UserId => {
  if (!/^\d+$/.test(s)) throw new Error("bad user id");
  return s as UserId;
};
const toBookingId = (s: string) => s as BookingId;

const cancel = (booking: BookingId, by: UserId) => `booking ${booking} cancelled by ${by}`;
const user = toUserId("7");
const booking = toBookingId("42");
console.log(cancel(booking, user));
// @ts-expect-error: swapped arguments no longer compile
cancel(user, booking);
