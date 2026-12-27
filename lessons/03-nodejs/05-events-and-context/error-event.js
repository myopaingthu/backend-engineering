import { EventEmitter, once } from "node:events";

try {
  new EventEmitter().emit("error", new Error("nobody listens"));
} catch (error) {
  console.log("thrown:", error.message);
}

// Wait for one event with a promise, and a timeout
const socket = new EventEmitter();
setTimeout(() => socket.emit("open", "hello"), 10);
const [greeting] = await once(socket, "open", { signal: AbortSignal.timeout(1000) });
console.log(greeting);
