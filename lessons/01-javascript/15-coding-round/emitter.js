class Emitter {
  #handlers = new Map();
  on(event, fn) {
    if (!this.#handlers.has(event)) this.#handlers.set(event, new Set());
    this.#handlers.get(event).add(fn);
    return () => this.off(event, fn);
  }
  off(event, fn) { this.#handlers.get(event)?.delete(fn); }
  once(event, fn) {
    const stop = this.on(event, (...args) => { stop(); fn(...args); });
    return stop;
  }
  emit(event, ...args) {
    // copy first: a handler may remove itself while we loop
    for (const fn of [...(this.#handlers.get(event) ?? [])]) fn(...args);
  }
}
const e = new Emitter();
e.once("sold", (id) => console.log("once", id));
const stop = e.on("sold", (id) => console.log("always", id));
e.emit("sold", 1);
e.emit("sold", 2);
stop();
e.emit("sold", 3);
