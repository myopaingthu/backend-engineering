type Route = { path: `/${string}`; auth: boolean };

const routes = {
  events: { path: "/v1/events", auth: false },
  bookings: { path: "/v1/bookings", auth: true },
} satisfies Record<string, Route>;

console.log(routes.events.path); // the key "events" is known, so a typo is an error
// @ts-expect-error: with `: Record<string, Route>` this typo would compile
routes.evnts;
