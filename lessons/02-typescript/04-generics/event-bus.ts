type Events = {
  "booking.held": { bookingId: string };
  "event.sold_out": { eventId: string; at: Date };
};

class Bus<E extends Record<string, unknown>> {
  #handlers = new Map<keyof E, Set<(payload: any) => void>>();
  on<K extends keyof E>(name: K, fn: (payload: E[K]) => void): void {
    this.#handlers.set(name, (this.#handlers.get(name) ?? new Set()).add(fn));
  }
  emit<K extends keyof E>(name: K, payload: E[K]): void {
    this.#handlers.get(name)?.forEach((fn) => fn(payload));
  }
}
const bus = new Bus<Events>();
bus.on("booking.held", (p) => console.log("held", p.bookingId)); // p is fully typed
bus.emit("booking.held", { bookingId: "b1" });
// @ts-expect-error: wrong payload for this event
bus.emit("booking.held", { eventId: "e1" });
